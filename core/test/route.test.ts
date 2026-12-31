import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { Type } from '@sinclair/typebox';
import { buildApp } from '../server/app';
import type { AppDefinition } from '../server/app';
import { SECURITY } from '../server/openapi';
import { checkRoutes, route } from '../server/route';
import type { RouteDefinition } from '../server/route';
import { EXAMPLE } from './fixtures/exampleApp';
import type { ExampleContext } from './fixtures/exampleApp';
import { closeNotes, openNotes } from './fixtures/notesApp';

// The table of routes (SRV-12): what an entry may say, and what the core makes of it.

const dirs: string[] = [];
after(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });

const entry = (changes: Partial<RouteDefinition>): RouteDefinition => ({
  ...route({
    method: 'GET', url: '/api/thing', auth: 'none', writesData: false,
    operationId: 'getThing', tag: 'example', summary: 'Returns the thing.', schema: { response: { 200: Type.Object({}) } }, handler: async () => ({}),
  }),
  ...changes,
} as RouteDefinition);

describe('the checks of the table', () => {
  const check = (table: RouteDefinition[], hasMembers = true) => () => checkRoutes(table, { hasMembers });

  it('accept entries that agree with themselves', () => {
    assert.doesNotThrow(check([
      entry({}),
      entry({ operationId: 'a', method: 'POST', csrf: true }),
      entry({ operationId: 'b', url: '/api/admin/thing', auth: 'admin' }),
      entry({ operationId: 'c', url: '/api/member/thing', auth: 'member', method: 'PUT', writesData: true, prepare: async () => undefined }),
      entry({ operationId: 'd', url: '/api/member/login', method: 'POST', csrf: true }),
      entry({ operationId: 'e', url: '/api/articles/:id', auth: 'viewer' }),
      entry({ operationId: undefined, url: '/uploads/:name', hide: true }),
    ]));
  });

  it('refuse an entry that would leave a route open, or says two things at once', () => {
    for (const [changes, problem] of [
      [{ url: '/api/admin/thing' }, /GET \/api\/admin\/thing needs auth: 'admin'/],
      [{ url: '/api/admin/thing', auth: 'viewer' }, /needs auth: 'admin'/],
      [{ auth: 'admin' }, /needs auth: 'admin' exactly when/],
      [{ url: '/api/member/thing' }, /needs auth: 'member'/],
      [{ url: '/api/member/thing', auth: 'viewer' }, /needs auth: 'member'/],
      [{ auth: 'member' }, /needs auth: 'member' exactly when/],
      [{ method: 'POST' }, /needs csrf: true/],
      [{ csrf: true }, /needs csrf: true exactly when/],
      [{ url: '/api/member/thing', auth: 'member', csrf: true }, /needs csrf: true exactly when/],
      [{ method: 'POST', auth: 'viewer' }, /auth: 'viewer' is not enough/],
      [{ schema: {} }, /no schema for its answer/],
      [{ url: '/thing' }, /not under \/api\//],
      [{ prepare: async () => undefined }, /writesData: true/],
      [{ rateLimit: { limit: () => ({ max: 1, windowMinutes: 1 }), perMember: true } }, /counts per member/],
    ] as [Partial<RouteDefinition>, RegExp][]) {
      assert.throws(check([entry(changes)]), problem, JSON.stringify(changes));
    }
    assert.throws(check([entry({ auth: 'viewer' })], false), /the app has none/);
  });

  it('refuse two entries for one route or one operation', () => {
    assert.throws(check([entry({ url: '/api/a/:id' }), entry({ url: '/api/a/:name', operationId: 'other' })]), /collide on GET \/api\/a\/:.*\/api\/a\/:id and GET \/api\/a\/:name/);
    assert.throws(check([entry({}), entry({ url: '/api/b' })]), /collide on getThing/);
  });
});

describe('the server built from the table', () => {
  async function build(changes: Partial<AppDefinition<ExampleContext>>) {
    const dir = mkdtempSync(path.join(tmpdir(), 'agt-core-route-'));
    dirs.push(dir);
    const context: ExampleContext = { ...openNotes(dir), apiKey: null };
    try {
      return { app: await buildApp({ ...EXAMPLE, ...changes }, context), context };
    } catch (error) {
      closeNotes(context);
      throw error;
    }
  }

  it("refuses an app's route that takes the place of the core's", async () => {
    await assert.rejects(build({ routes: () => [entry({ url: '/api/health' })] }), /collide on GET \/api\/health/);
  });

  it('refuses a route that is not in the table', async () => {
    await assert.rejects(build({ start: (app) => { app.get('/api/hidden', () => ({})); } }), /GET \/api\/hidden is not in the table of routes/);
    await assert.rejects(build({ start: (app) => { app.get('/hidden', () => ({})); } }), /GET \/hidden is not in the table of routes/);
  });

  it('lists every route with the access its entry states', async () => {
    const { app, context } = await build({
      members: { roles: ['Editor'], securityLevels: false },
      routes: () => [
        entry({}), entry({ url: '/api/member/thing', auth: 'member', operationId: 'a' }),
        entry({ url: '/api/member/thing', auth: 'member', method: 'POST', operationId: 'b' }),
        entry({ url: '/api/shown', auth: 'viewer', operationId: 'c' }),
        entry({ url: '/api/open', csrf: true, method: 'POST', operationId: 'd' }),
      ],
    });
    try {
      const { paths } = (await app.inject({ method: 'GET', url: '/api/openapi.json' })).json();
      for (const [url, method, security] of [
        ['/api/thing', 'get', SECURITY.public], ['/api/member/thing', 'get', SECURITY.memberRead], ['/api/member/thing', 'post', SECURITY.memberWrite],
        ['/api/shown', 'get', SECURITY.viewer], ['/api/open', 'post', SECURITY.csrf],
        ['/api/admin/settings', 'get', SECURITY.adminRead], ['/api/admin/settings', 'put', SECURITY.adminWrite], ['/api/setup', 'post', SECURITY.csrf],
      ] as const) {
        assert.deepEqual(paths[url][method].security, security, `${method} ${url}`);
        assert.ok(paths[url][method].responses.default, `${method} ${url} has the error answer`);
      }
      const documented = Object.values(paths as Record<string, object>).flatMap((operations) => Object.keys(operations)).length;
      assert.equal(documented, app.apiRoutes.filter((candidate) => !candidate.hide).length);
    } finally {
      await app.close();
      closeNotes(context);
    }
  });
});
