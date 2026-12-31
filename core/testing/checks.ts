/**
 * Tests that every app has to pass, each called once from a test file of the app, which runs in the app's folder: the
 * version and its changelog, the API document, the error codes and the example configuration. The checks of the strings are in `translations.ts`.
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { SECURITY } from '../server/openapi';
import { closedAfterTests, CSRF, setupAdmin } from './server';
import type { TestServer } from './server';

type CreateServer = (options?: { version?: string }) => Promise<Pick<TestServer, 'app' | 'context' | 'close'>>;

/** The suite's folder: the one with the lock file. */
function suiteFolder(): string {
  let folder = process.cwd();
  while (!existsSync(path.join(folder, 'package-lock.json'))) {
    if (path.dirname(folder) === folder) throw new Error('No package-lock.json above this folder.');
    folder = path.dirname(folder);
  }
  return folder;
}

const readJson = <T>(file: string) => JSON.parse(readFileSync(file, 'utf8')) as T;

// ------------------------------------------------------------------ versions

/** SemVer 2.0.0 without build metadata, optionally with a stage before the final version, such as `-rc.1`. */
const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-(alpha|beta|rc)\.[1-9]\d*)?$/;
const HEADING = /^## \[([^\]]+)\] - (Unreleased|\d{4}-\d{2}-\d{2})$/;
const GROUPS = ['Upgrade notes', 'Added', 'Changed', 'Deprecated', 'Removed', 'Fixed', 'Security'];

interface Section { version: string; date: string; groups: string[] }

function changelogSections(): Section[] {
  const sections: Section[] = [];
  for (const line of readFileSync('CHANGELOG.md', 'utf8').split('\n')) {
    if (line.startsWith('## ')) {
      const match = HEADING.exec(line);
      assert.ok(match, `Malformed CHANGELOG heading: ${line}`);
      sections.push({ version: match[1], date: match[2], groups: [] });
    } else if (line.startsWith('### ')) {
      assert.ok(sections.length > 0, `Group outside a version section: ${line}`);
      sections[sections.length - 1].groups.push(line.slice(4));
    }
  }
  return sections;
}

const compare = (a: string, b: string) => {
  // A final version comes after its stages, and the stages' names are in alphabetical order.
  const [pa, pb] = [a, b].map((version) => version.split(/[.-]/)).map(([major, minor, patch, stage = 'z', n = '0']) => ({ numbers: [major, minor, patch].map(Number), stage, n: Number(n) }));
  return pa.numbers[0] - pb.numbers[0] || pa.numbers[1] - pb.numbers[1] || pa.numbers[2] - pb.numbers[2]
    || Number(pa.stage > pb.stage) - Number(pa.stage < pb.stage) || pa.n - pb.n;
};

/** The app's version is the same everywhere, and `CHANGELOG.md` is in order (§21). */
export function checkVersions(createServer: CreateServer): void {
  describe('versioning', () => {
    const server = closedAfterTests(createServer);
    const { version } = readJson<{ version: string }>('package.json');

    it('package.json holds a valid SemVer version that package-lock.json follows', () => {
      const suite = suiteFolder();
      const { packages } = readJson<{ packages: Record<string, { version: string }> }>(path.join(suite, 'package-lock.json'));
      assert.match(version, SEMVER);
      assert.equal(packages[path.relative(suite, process.cwd()).replaceAll(path.sep, '/')]?.version, version);
    });

    it('the newest CHANGELOG heading is the package.json version', () => {
      const sections = changelogSections();
      assert.ok(sections.length > 0, 'CHANGELOG.md has no version sections');
      assert.equal(sections[0].version, version);
    });

    it('CHANGELOG sections are valid, newest first, and only the newest may be unreleased', () => {
      const sections = changelogSections();
      sections.forEach((section, index) => {
        assert.match(section.version, SEMVER);
        if (index > 0) {
          assert.ok(compare(sections[index - 1].version, section.version) > 0, `${section.version} is out of order`);
          assert.notEqual(section.date, 'Unreleased', `${section.version} is not the newest but is unreleased`);
        }
        assert.ok(section.groups.length > 0, `${section.version} has no groups`);
        const order = section.groups.map((group) => GROUPS.indexOf(group));
        assert.ok(order.every((position) => position >= 0), `${section.version} has an unknown group: ${section.groups.join(', ')}`);
        assert.deepEqual(order, [...new Set(order)].sort((a, b) => a - b), `${section.version} groups are out of order or repeated`);
      });
    });

    it('every major version has Upgrade notes, a stage before one may have them, and no other version does', () => {
      for (const section of changelogSections()) {
        const [major, minor, patch] = section.version.split('-')[0].split('.').map(Number);
        const isMajor = major >= 1 && minor === 0 && patch === 0 && section.version !== '1.0.0';
        const hasNotes = section.groups.includes('Upgrade notes');
        if (isMajor && section.version.includes('-')) continue;
        if (isMajor) assert.ok(hasNotes, `${section.version} is a major version without Upgrade notes`);
        else assert.ok(!hasNotes, `${section.version} is not a major version but has Upgrade notes`);
      }
    });

    it('/api/openapi.json and GET /api/admin/session report the package.json version', async () => {
      const test = await server({ version });
      const cookie = await setupAdmin(test);
      const openapi = await test.app.inject({ method: 'GET', url: '/api/openapi.json' });
      assert.equal(openapi.statusCode, 200);
      assert.equal((openapi.json() as { info: { version: string } }).info.version, version);
      const session = await test.app.inject({ method: 'GET', url: '/api/admin/session', headers: { cookie } });
      assert.equal(session.statusCode, 200);
      assert.equal((session.json() as { version: string }).version, version);
    });
  });
}

// ------------------------------------------------------------------ the API document

interface Operation {
  operationId?: string;
  tags?: string[];
  summary?: string;
  security?: Record<string, string[]>[];
  requestBody?: { content: Record<string, unknown> };
  responses?: Record<string, { content?: Record<string, { schema?: unknown }> }>;
}
interface OpenApiDocument {
  openapi: string;
  info: { version: string };
  tags: { name: string }[];
  paths: Record<string, Record<string, Operation>>;
  components: { securitySchemes: Record<string, unknown> };
}

/** Fastify `/api/events/:id` → OpenAPI `/api/events/{id}`. */
const openApiPath = (url: string) => url.replace(/:([A-Za-z0-9_]+)/g, '{$1}');
/** Fills path parameters with a syntactically valid UUID. */
const concrete = (url: string) => url.replace(/:[A-Za-z0-9_]+/g, '00000000-0000-4000-8000-000000000000');

/**
 * The API document describes every route completely, and no admin route answers without a session. `isViewerRoute` says
 * which public reads show a signed-in member more, written out by hand in the app's test.
 */
export function checkApiDocument(createServer: CreateServer, isViewerRoute: (url: string) => boolean): void {
  describe('OpenAPI document', () => {
    const server = closedAfterTests(createServer);
    const documentOf = async ({ app }: Pick<TestServer, 'app'>) =>
      (await app.inject({ method: 'GET', url: '/api/openapi.json' })).json() as OpenApiDocument;

    it('is served at /api/openapi.json as OpenAPI 3.1 with the app version', async () => {
      const test = await server();
      const doc = await documentOf(test);
      assert.equal(doc.openapi, '3.1.0');
      assert.equal(doc.info.version, test.context.version);
      assert.deepEqual(Object.keys(doc.components.securitySchemes).sort(), ['csrfHeader', 'memberSessionCookie', 'sessionCookie']);
      assert.equal(doc.paths['/api/openapi.json'], undefined, 'the document does not describe itself');
    });

    it('describes every API route completely', async () => {
      const test = await server();
      const doc = await documentOf(test);
      const routes = test.app.apiRoutes.filter((route) => !route.hide);
      assert.ok(routes.length >= 15, `expected all API routes to be collected, got ${routes.length}`);
      const tags = doc.tags.map((tag) => tag.name);

      const operationIds = new Set<string>();
      for (const route of routes) {
        const label = `${route.method} ${route.url}`;
        const operation = doc.paths[openApiPath(route.url)]?.[route.method.toLowerCase()];
        assert.ok(operation, `${label} is in the OpenAPI document`);
        assert.ok(operation.operationId, `${label} has an operationId`);
        assert.ok(!operationIds.has(operation.operationId), `${label} has a unique operationId`);
        operationIds.add(operation.operationId);
        assert.ok(operation.tags && operation.tags.length > 0, `${label} has tags`);
        for (const tag of operation.tags) assert.ok(tags.includes(tag), `${label} has the tag ${tag}, which the document does not describe`);
        assert.ok(operation.summary, `${label} has a summary`);
        assert.ok(Array.isArray(operation.security), `${label} declares its security requirements`);

        const responses = operation.responses ?? {};
        const success = Object.keys(responses).filter((status) => /^2\d\d$/.test(status));
        assert.ok(success.length > 0, `${label} documents a 2xx response`);
        for (const status of success) {
          if (status === '204') continue;
          const content = responses[status].content ?? {};
          assert.ok(Object.values(content).some((media) => media.schema), `${label} ${status} has a response schema`);
        }
        assert.ok(responses.default?.content?.['application/json']?.schema, `${label} documents the error body as default`);

        // The API-11 table: what each route really requires.
        const signIn = ['/api/setup', '/api/admin/login', '/api/member/login', '/api/member/iam/login'];
        const expected = signIn.includes(route.url) ? SECURITY.csrf
          : route.url.startsWith('/api/admin/') ? route.method === 'GET' ? SECURITY.adminRead : SECURITY.adminWrite
            : route.url.startsWith('/api/member/') ? route.method === 'GET' ? SECURITY.memberRead : SECURITY.memberWrite
              : isViewerRoute(route.url) ? SECURITY.viewer : route.method === 'GET' ? SECURITY.public : SECURITY.csrf;
        assert.deepEqual(operation.security, expected, `${label} security`);
      }
    });

    it('documents multipart uploads with their form fields', async () => {
      const doc = await documentOf(await server());
      const content = doc.paths['/api/admin/restore'].post.requestBody?.content ?? {};
      assert.ok(content['multipart/form-data'], 'POST /api/admin/restore documents a multipart body');
    });
  });

  describe('admin route protection', () => {
    const server = closedAfterTests(createServer);

    it('rejects every admin route without a session, and every admin mutation without the CSRF header', async () => {
      const test = await server();
      const adminRoutes = test.app.apiRoutes.filter((route) =>
        route.url.startsWith('/api/admin/') && route.url !== '/api/admin/login');
      assert.ok(adminRoutes.length >= 10);
      for (const route of adminRoutes) {
        const anonymous = await test.app.inject({ method: route.method, url: concrete(route.url), headers: CSRF });
        assert.equal(anonymous.statusCode, 401, `${route.method} ${route.url} without a session`);
        assert.equal(anonymous.json().error, 'unauthorized');
      }

      const cookie = await setupAdmin(test);
      for (const route of adminRoutes.filter((candidate) => candidate.method !== 'GET')) {
        const noCsrf = await test.app.inject({ method: route.method, url: concrete(route.url), headers: { cookie } });
        assert.equal(noCsrf.statusCode, 403, `${route.method} ${route.url} without the CSRF header`);
        assert.equal(noCsrf.json().error, 'csrf');
      }
    });

    it('returns the error body for schema violations', async () => {
      const test = await server();
      const cookie = await setupAdmin(test);
      const response = await test.app.inject({
        method: 'POST', url: '/api/admin/password', headers: { cookie, ...CSRF }, payload: { newPassword: 'x', unexpected: true },
      });
      assert.equal(response.statusCode, 400);
      assert.equal(response.json().error, 'validation_failed');
      assert.equal(typeof response.json().message, 'string');
      // Missing and unknown properties are reported with their field codes (API-6).
      const fields = response.json().fields as { field: string; code: string }[];
      assert.ok(fields.some((field) => field.field === 'currentPassword' && field.code === 'required'), JSON.stringify(fields));
    });
  });
}

// ------------------------------------------------------------------ error codes

/** Every code that the app, the core and the app's libraries send is one the app lists and documents (API-6). */
export function checkErrorCodes(createServer: CreateServer, codes: { errors: readonly string[]; fields: readonly string[] }): void {
  describe('the lists of error codes (API-6)', () => {
    const server = closedAfterTests(createServer);

    it('every error code the server sends is a documented code', () => {
      const sent = new Set<string>();
      // The app's own code, and what it sends through the core and its libraries.
      const shared = Object.keys(readJson<{ dependencies: Record<string, string> }>('package.json').dependencies)
        .filter((name) => name.startsWith('@agt/')).map((name) => path.join(suiteFolder(), 'node_modules', name, 'server'));
      assert.ok(shared.length > 0);
      for (const folder of ['server', ...shared]) {
        for (const file of (existsSync(folder) ? readdirSync(folder) : []).filter((name) => name.endsWith('.ts'))) {
          const source = readFileSync(path.join(folder, file), 'utf8');
          for (const match of source.matchAll(/HttpError\(\d{3}, '([a-z_]+)'/g)) sent.add(match[1]);
          for (const match of source.matchAll(/error: '([a-z_]+)'/g)) sent.add(match[1]);
        }
      }
      assert.ok(sent.size > 20);
      for (const code of sent) assert.ok(codes.errors.includes(code), `${code} is not in the app's lists of error codes`);
    });

    it('lists every error and field code in the OpenAPI schema descriptions', async () => {
      const test = await server();
      const schemas = (await test.app.inject({ method: 'GET', url: '/api/openapi.json' })).body;
      for (const code of [...codes.errors, ...codes.fields]) assert.ok(schemas.includes(`\`${code}\``), code);
    });
  });
}

// ------------------------------------------------------------------ config.example.yaml

/** `config.example.yaml` is valid once its lines are uncommented, and names every setting of the dashboard (CFG-4). */
export function checkConfigExample(parse: (text: string) => unknown, settings: readonly string[]): void {
  it('ships an example config that parses and documents every dashboard setting', () => {
    const text = readFileSync('config.example.yaml', 'utf8');
    parse(text.split('\n').map((line) => line.replace(/^(\s*)# ?(?=[a-zA-Z]+:)/, '$1')).join('\n'));
    for (const key of settings) assert.ok(text.includes(`${key.split('.').pop()}:`), `${key} is documented`);
  });
}
