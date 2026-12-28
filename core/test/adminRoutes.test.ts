import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../server/app';
import { resolveCoreConfig } from '../server/config';
import { EXAMPLE, settingsChanges } from './fixtures/exampleApp';
import type { ExampleContext } from './fixtures/exampleApp';
import { closeNotes, openNotes } from './fixtures/notesApp';

// The dashboard's settings and logs, which every app gets from the core.

const CSRF = { 'x-agt-request': '1' };
const dir = mkdtempSync(path.join(tmpdir(), 'agt-core-admin-'));
let context: ExampleContext;
let app: FastifyInstance;
let cookie = '';

before(async () => {
  const notes = openNotes(dir);
  const file = { site: { supportUrl: 'https://example.org/help' } };
  context = { ...notes, apiKey: null, config: resolveCoreConfig(file, 'site: …', notes.config.filePath, { app: 'agt-example', port: 8099, envHost: undefined, baseDir: dir }) };
  context.setupPassword = 'temporary-setup-password';
  app = await buildApp(EXAMPLE, context);
  const setup = await app.inject({
    method: 'POST', url: '/api/setup', headers: CSRF,
    payload: { setupPassword: context.setupPassword, username: 'admin', password: 'correct horse battery staple' },
  });
  assert.equal(setup.statusCode, 201, setup.body);
  cookie = String(setup.headers['set-cookie']).split(';')[0];
});
after(async () => {
  await app.close();
  closeNotes(context);
  rmSync(dir, { recursive: true, force: true });
});

const get = (url: string) => app.inject({ method: 'GET', url, headers: { cookie } });
const put = (values: object) => app.inject({ method: 'PUT', url: '/api/admin/settings', headers: { cookie, ...CSRF }, payload: { values } });
const state = async (key: string) => {
  const { value, source, locked } = (await get('/api/admin/settings')).json().find((item: { key: string }) => item.key === key);
  return { value, source, locked };
};

describe('the settings routes (CFG-6 to CFG-8)', () => {
  it('change a setting, tell the app its old value, and reset it to its default', async () => {
    assert.deepEqual(await state('site.title'), { value: 'Example', source: 'default', locked: false });
    assert.equal((await put({ 'site.title': 'Changed' })).statusCode, 200);
    assert.deepEqual(await state('site.title'), { value: 'Changed', source: 'dashboard', locked: false });
    const entry = context.logs.listAudit({ action: 'updateSettings' }, 1).items[0];
    assert.equal(entry.actor, 'admin');
    assert.deepEqual(entry.details, { changes: [{ key: 'site.title', old: 'Example', new: 'Changed' }] });

    assert.equal((await put({ 'site.title': null })).statusCode, 200);
    assert.deepEqual(await state('site.title'), { value: 'Example', source: 'default', locked: false });
    assert.deepEqual(settingsChanges, [{ before: 'Example', after: 'Changed' }, { before: 'Changed', after: 'Example' }]);
  });

  it('change nothing when one key is refused', async () => {
    assert.deepEqual(await state('site.supportUrl'), { value: 'https://example.org/help', source: 'config', locked: true });
    for (const [key, value, status, error] of [
      ['site.supportUrl', 'https://example.net', 409, 'defined_in_config'], ['site.other', 'x', 400, 'unknown_setting'],
      ['backup.maxEntries', 0, 400, 'invalid_setting'],
    ] as const) {
      const response = await put({ 'site.title': 'Changed', [key]: value });
      assert.equal(response.statusCode, status, key);
      assert.equal(response.json().error, error);
      assert.equal((await state('site.title')).value, 'Example', key);
    }
  });

  it('change nothing when what the app has to do fails', async () => {
    assert.equal((await put({ 'site.title': 'Fail' })).statusCode, 500);
    assert.equal((await state('site.title')).value, 'Example');
  });
});

describe('the log routes (LOG-18, LOG-22)', () => {
  it("export under the app's own name, and audit the export", async () => {
    const response = await get('/api/admin/logs/audit/export?format=csv&action=setupAdmin');
    assert.equal(response.statusCode, 200);
    assert.match(String(response.headers['content-disposition']), /filename="agt-example-audit-log-.*\.csv"/);
    assert.equal(response.body.trim().split('\r\n').length, 2);
    assert.deepEqual(context.logs.listAudit({ action: 'exportAuditLog' }, 1).items[0].details, { format: 'csv', filters: { action: 'setupAdmin' } });
  });

  it('clear the server log, but offer no way to change the audit log', async () => {
    context.logs.writeServer({ level: 'warn', source: 'test', message: 'careful' });
    assert.ok((await get('/api/admin/logs/server/summary')).json().unseenWarnings > 0);
    assert.equal((await app.inject({ method: 'DELETE', url: '/api/admin/logs/server', headers: { cookie, ...CSRF } })).statusCode, 204);
    assert.deepEqual((await get('/api/admin/logs/server')).json(), { items: [], nextCursor: null });
    assert.deepEqual(app.apiRoutes.filter((route) => route.url.startsWith('/api/admin/logs/audit') && route.method !== 'GET'), []);
  });

  it('are for the Admin only, like the settings', async () => {
    for (const url of ['/api/admin/settings', '/api/admin/logs/server', '/api/admin/logs/audit', '/api/admin/logs/audit/export']) {
      assert.equal((await app.inject({ method: 'GET', url })).statusCode, 401, url);
    }
    assert.equal((await app.inject({ method: 'PUT', url: '/api/admin/settings', headers: { cookie }, payload: { values: {} } })).statusCode, 403);
  });
});
