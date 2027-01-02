import assert from 'node:assert/strict';
import { after, describe, it } from 'node:test';
import fastifyCookie from '@fastify/cookie';
import fastifyRateLimit from '@fastify/rate-limit';
import { Type } from '@sinclair/typebox';
import Fastify from 'fastify';
import type { FastifyInstance } from 'fastify';
import { adminAuthRoutes } from '../server/adminAuth';
import { registerAuthentication } from '../server/authentication';
import { cookieName, envName, resolveCoreConfig } from '../server/config';
import type { CoreContext } from '../server/context';
import { OperationLock, registerOperationLock } from '../server/dataWrite';
import { HttpError } from '../server/http';
import { LogStore } from '../server/logs';
import { SECURITY, registerOpenApi } from '../server/openapi';
import { registerRoutes, route } from '../server/route';
import { isRecoveryRequest, recoverySessionOf, signedInAdmin } from '../server/session';
import { openSqlite } from '../server/sqlite';

const CSRF = { 'x-agt-request': '1' };
const SETUP = { setupPassword: 'temporary-setup-password', username: 'admin', password: 'correct horse battery staple' };
const LOGIN = { username: SETUP.username, password: SETUP.password };

const apps: FastifyInstance[] = [];
after(async () => { for (const app of apps) await app.close(); });

/** A small app of its own that lets no member in. */
async function example(setupPassword: string | null = SETUP.setupPassword) {
  const db = openSqlite(':memory:');
  db.exec(`CREATE TABLE admin (id INTEGER PRIMARY KEY CHECK (id = 1), username TEXT NOT NULL, password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL) STRICT;
    CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, created_at TEXT NOT NULL, expires_at TEXT NOT NULL) STRICT;`);
  const context: CoreContext = {
    config: resolveCoreConfig({}, null, 'config.yaml', { app: 'agt-example', port: 8099, envHost: undefined, baseDir: '/srv' }),
    db, logs: LogStore.open(':memory:'), setupPassword, version: '1.2.3', operation: new OperationLock(),
  };
  const thing = (url: string, auth: 'none' | 'admin' | 'member', method: 'GET' | 'POST' = 'GET') => route({
    method, url, auth, writesData: false, hide: true, schema: {}, handler: async (request) => ({ admin: signedInAdmin(context, request) }),
  });
  const table = [
    ...adminAuthRoutes(context),
    thing('/api/admin/thing', 'admin'), thing('/api/member/thing', 'member'), thing('/api/member/thing', 'member', 'POST'), thing('/api/open', 'none'),
    route({ method: 'GET', url: '/api/openapi.json', auth: 'none', writesData: false, hide: true, schema: {}, handler: async () => app.swagger() }),
  ];
  const app = Fastify();
  apps.push(app);
  await app.register(fastifyCookie);
  registerOperationLock(app, context.operation, (request) => isRecoveryRequest(context, request));
  registerAuthentication(app, context, table, () => { throw new HttpError(401, 'unauthorized', 'No members.'); });
  await registerOpenApi(app, context, { title: 'Example API', description: 'An example.', tags: [] });
  await app.register(fastifyRateLimit, { global: false });
  app.setErrorHandler((error: Error & { statusCode?: number }, _request, reply) => reply.status(error.statusCode ?? 500)
    .send(error instanceof HttpError ? { error: error.code, message: error.message, fields: error.fields } : { error: 'other', message: error.message }));
  registerRoutes(app, context, table, {
    errorResponses: { default: Type.Object({ error: Type.String(), message: Type.String(), fields: Type.Optional(Type.Array(Type.Object({ field: Type.String(), code: Type.String() }))) }) },
  });
  const post = (url: string, payload: object = {}, headers: Record<string, string> = {}) =>
    app.inject({ method: 'POST', url, payload, headers: { ...CSRF, ...headers } });
  const get = (url: string, headers: Record<string, string> = {}) => app.inject({ method: 'GET', url, headers });
  return { app, context, post, get };
}
const cookieOf = (response: { headers: Record<string, unknown> }) => String(response.headers['set-cookie']).split(';')[0];

describe('names (NAME-2, CFG-2)', () => {
  it("come from the app's package name", () => {
    assert.equal(cookieName('agt-example-app', 'session'), 'agt_example_app_session');
    assert.equal(envName('agt-example-app', 'SETUP_PASSWORD'), 'AGT_EXAMPLE_APP_SETUP_PASSWORD');
  });
});

describe('first-run setup (AUTH-5)', () => {
  it("names the app's own variable when the setup password is missing", async () => {
    const { post, get } = await example(null);
    assert.deepEqual((await get('/api/setup/status')).json(), { adminExists: false, setupPasswordConfigured: false });
    const response = await post('/api/setup', SETUP);
    assert.equal(response.statusCode, 503);
    assert.match(response.json().message, /^AGT_EXAMPLE_SETUP_PASSWORD is not set\./);
  });

  it('needs the CSRF header, the setup password and a new password, and runs once', async () => {
    const { app, post } = await example();
    assert.equal((await app.inject({ method: 'POST', url: '/api/setup', payload: SETUP })).json().error, 'csrf');
    assert.equal((await post('/api/setup', { ...SETUP, setupPassword: 'wrong' })).json().error, 'invalid_setup_password');
    const codes = async (body: object) => ((await post('/api/setup', body)).json().fields as { code: string }[]).map(({ code }) => code);
    assert.deepEqual(await codes({ ...SETUP, username: ' ', password: 'short' }), ['required', 'too_short']);
    assert.deepEqual(await codes({ ...SETUP, password: SETUP.setupPassword }), ['same_as_setup_password']);
    const created = await post('/api/setup', SETUP);
    assert.equal(created.statusCode, 201);
    assert.match(String(created.headers['set-cookie']), /^agt_example_session=[\w-]{43}; .*HttpOnly.*SameSite=Strict/);
    assert.equal((await post('/api/setup', SETUP)).statusCode, 410);
  });
});

describe('the Admin (AUTH-3, AUTH-4, AUTH-9)', () => {
  it('signs in and out, and changing the password ends every other session', async () => {
    const { post, get } = await example();
    const first = cookieOf(await post('/api/setup', SETUP));
    for (const wrong of [{ ...LOGIN, password: 'wrong' }, { ...LOGIN, username: 'other' }]) {
      const response = await post('/api/admin/login', wrong);
      assert.deepEqual([response.statusCode, response.json().error], [401, 'invalid_credentials']);
    }
    const second = cookieOf(await post('/api/admin/login', LOGIN));
    assert.deepEqual((await get('/api/admin/session', { cookie: second })).json(), {
      username: 'admin', setupPasswordStillSet: true, csrfHeader: 'x-agt-request', version: '1.2.3',
    });
    const change = { currentPassword: LOGIN.password, newPassword: 'a brand new long password' };
    assert.equal((await post('/api/admin/password', { ...change, currentPassword: 'wrong' }, { cookie: second })).statusCode, 401);
    const third = cookieOf(await post('/api/admin/password', change, { cookie: second }));
    for (const [cookie, status] of [[first, 401], [second, 401], [third, 200]] as const) {
      assert.equal((await get('/api/admin/session', { cookie })).statusCode, status);
    }
    assert.equal((await post('/api/admin/login', LOGIN)).statusCode, 401);
    assert.equal((await post('/api/admin/logout', {}, { cookie: third })).statusCode, 200);
    assert.equal((await get('/api/admin/session', { cookie: third })).statusCode, 401);
  });

  it('changes the username with the current password, which ends every other session', async () => {
    const { context, post, get } = await example();
    const first = cookieOf(await post('/api/setup', SETUP));
    const second = cookieOf(await post('/api/admin/login', LOGIN));
    const change = (username: string, currentPassword = LOGIN.password, cookie = second) => post('/api/admin/username', { currentPassword, username }, { cookie });
    assert.equal((await change('captain', LOGIN.password, '')).statusCode, 401);
    assert.deepEqual([(await change('captain', 'wrong')).json().error, (await change('  ')).json().fields], ['invalid_credentials', [{ field: 'username', code: 'required' }]]);
    assert.equal((await change('x'.repeat(65))).statusCode, 400);
    assert.equal((await get('/api/admin/session', { cookie: first })).statusCode, 200, 'a refused change ends nothing');
    const response = await change(' Captain ');
    assert.deepEqual(response.json(), { username: 'Captain' });
    const third = cookieOf(response);
    for (const [cookie, status] of [[first, 401], [second, 401], [third, 200]] as const) {
      assert.equal((await get('/api/admin/session', { cookie })).statusCode, status);
    }
    assert.equal((await post('/api/admin/login', LOGIN)).statusCode, 401);
    assert.equal((await post('/api/admin/login', { ...LOGIN, username: 'Captain' })).statusCode, 200);
    assert.equal((context.db.prepare('SELECT count(*) AS n FROM admin').get() as { n: number }).n, 1);
  });

  it('guards the admin routes, and an address under them without a route', async () => {
    const { app, post, get } = await example();
    assert.equal((await get('/api/admin/thing')).statusCode, 401);
    assert.equal((await get('/api/admin/no-such-route')).statusCode, 401);
    const cookie = cookieOf(await post('/api/setup', SETUP));
    assert.deepEqual((await get('/api/admin/thing', { cookie })).json(), { admin: 'admin' });
    assert.equal((await app.inject({ method: 'POST', url: '/api/admin/logout', headers: { cookie } })).json().error, 'csrf');
  });

  it("asks the app about members only, with the CSRF header on writes", async () => {
    const { app, get, post } = await example();
    assert.deepEqual((await get('/api/open')).json(), { admin: null });
    assert.equal((await get('/api/member/thing')).json().message, 'No members.');
    assert.equal((await get('/api/member/no-such-route')).statusCode, 401);
    assert.equal((await get('/api/no-such-route')).statusCode, 404);
    assert.equal((await app.inject({ method: 'POST', url: '/api/no-such-route' })).json().error, 'csrf');
    // The sign-ins are open, but not without the CSRF header.
    assert.equal((await app.inject({ method: 'POST', url: '/api/admin/login', payload: LOGIN })).json().error, 'csrf');
    assert.equal((await app.inject({ method: 'POST', url: '/api/member/thing' })).json().error, 'csrf');
    assert.equal((await post('/api/member/thing')).json().error, 'unauthorized');
  });

  it('admits only the restoring session while a restore is failed (BAK-11)', async () => {
    const { context, post, get } = await example();
    const cookie = cookieOf(await post('/api/setup', SETUP));
    const other = cookieOf(await post('/api/admin/login', LOGIN));
    const session = recoverySessionOf(context, { cookies: { agt_example_session: cookie.split('=')[1] } } as never);
    await context.operation.run('restore', async () => { context.operation.markFailed(); throw new Error('failed'); }, { session }).catch(() => undefined);
    assert.equal((await get('/api/admin/session', { cookie })).json().username, 'admin');
    assert.equal((await get('/api/admin/thing', { cookie })).statusCode, 503);
    assert.equal((await get('/api/admin/session', { cookie: other })).statusCode, 503);
  });
});

describe('the API document (API-10, API-11)', () => {
  it("describes the routes with the app's name and cookies", async () => {
    const { get } = await example();
    const doc = (await get('/api/openapi.json')).json();
    assert.equal(doc.info.title, 'Example API');
    assert.equal(doc.components.securitySchemes.sessionCookie.name, 'agt_example_session');
    assert.deepEqual(doc.paths['/api/admin/password'].post.security, SECURITY.adminWrite);
    assert.equal(doc.paths['/api/openapi.json'], undefined);
  });
});
