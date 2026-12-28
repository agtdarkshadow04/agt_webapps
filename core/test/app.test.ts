import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../server/app';
import { CONTENT_SECURITY_POLICY } from '../server/headers';
import { EXAMPLE } from './fixtures/exampleApp';
import type { ExampleContext } from './fixtures/exampleApp';
import { closeNotes, openNotes } from './fixtures/notesApp';

const dir = mkdtempSync(path.join(tmpdir(), 'agt-core-app-'));
const staticDir = path.join(dir, 'dist');
let context: ExampleContext;
let app: FastifyInstance;
const get = (url: string) => app.inject({ method: 'GET', url });

before(async () => {
  mkdirSync(path.join(staticDir, 'assets'), { recursive: true });
  for (const name of ['index.html', 'admin.html', 'embed.html', 'closed.html', 'assets/app.js']) writeFileSync(path.join(staticDir, name), `this is ${name}`);
  context = { ...openNotes(dir), apiKey: null };
  app = await buildApp(EXAMPLE, context, { staticDir });
});
after(async () => {
  await app.close();
  closeNotes(context);
  rmSync(dir, { recursive: true, force: true });
});

describe('response headers (SEC-1..SEC-3)', () => {
  it('are on every response, whatever its status', async () => {
    for (const [url, status] of [['/', 200], ['/api/health', 200], ['/api/missing', 404], ['/api/broken', 500], ['/assets/app.js', 200], ['/closed', 200]] as const) {
      const { statusCode, headers } = await get(url);
      assert.equal(statusCode, status, url);
      assert.equal(headers['content-security-policy'], CONTENT_SECURITY_POLICY, url);
      assert.equal(headers['x-frame-options'], 'DENY', url);
      assert.equal(headers['x-content-type-options'], 'nosniff', url);
      assert.equal(headers['referrer-policy'], 'strict-origin-when-cross-origin', url);
      assert.equal(headers['cross-origin-opener-policy'], 'same-origin', url);
      assert.match(String(headers['cache-control']), url.startsWith('/assets/') ? /immutable/ : /no-store/, url);
    }
  });

  it('let only an embed page be framed, by its origins (EMB-2)', async () => {
    const { headers } = await get('/embed');
    assert.equal(headers['content-security-policy'], CONTENT_SECURITY_POLICY.replace("frame-ancestors 'none'", 'frame-ancestors https://example.org'));
    assert.equal(headers['x-frame-options'], undefined);
  });
});

describe('pages (SRV-9, EMB-1)', () => {
  it('are served at their own paths only', async () => {
    assert.equal((await get('/')).body, 'this is index.html');
    assert.equal((await get('/admin')).body, 'this is admin.html');
    assert.equal((await get('/admin/')).headers.location, '/admin');
    assert.equal((await get('/embed')).body, 'this is embed.html');
    for (const url of ['/embed.html', '/embed/', '/closed.html']) assert.equal((await get(url)).statusCode, 404, url);
  });
});

describe('errors (API-6)', () => {
  const note = (payload: object | string) => app.inject({ method: 'POST', url: '/api/notes', payload, headers: { 'content-type': 'application/json', 'x-agt-request': '1' } });
  const codes = async (payload: object) => {
    const response = await note(payload);
    assert.equal(response.statusCode, 400);
    assert.equal(response.json().error, 'validation_failed');
    const { field, code, params } = response.json().fields[0];
    return [field, code, params];
  };

  it('name each field that fails its schema, with a code', async () => {
    assert.deepEqual(await codes({}), ['text', 'required', undefined]);
    assert.deepEqual(await codes({ text: '' }), ['text', 'required', undefined]);
    assert.deepEqual(await codes({ text: 'too long' }), ['text', 'too_long', { max: 5 }]);
    assert.deepEqual(await codes({ text: 'ok', code: 'a' }), ['code', 'too_short', { min: 3 }]);
    assert.deepEqual(await codes({ text: 'ok', count: 10 }), ['count', 'out_of_range', { max: 9 }]);
    assert.deepEqual(await codes({ text: 'ok', count: 0 }), ['count', 'out_of_range', { min: 1 }]);
    assert.deepEqual(await codes({ text: 'ok', tags: ['a', 'b'] }), ['tags', 'too_many', { max: 1 }]);
    assert.deepEqual(await codes({ text: 'ok', other: 1 }), ['other', 'not_allowed', undefined], 'refused, not dropped');
  });

  it('have a standard code when Fastify refuses the request', async () => {
    const malformed = await note('{');
    assert.equal(malformed.statusCode, 400);
    assert.equal(malformed.json().error, 'invalid_request');
    const large = await note({ text: 'x'.repeat(3 * 1024 * 1024) });
    assert.equal(large.statusCode, 413);
    assert.deepEqual([large.json().error, large.json().params], ['file_too_large', { maxBytes: 2 * 1024 * 1024 }]);
    const refused = await get('/api/refused');
    assert.equal(refused.statusCode, 409);
    assert.deepEqual([refused.json().error, refused.json().params], ['conflict', { version: 2 }]);
  });

  it('say when to try again after too many requests (SEC-7)', async () => {
    const { max } = context.config.rateLimits.login;
    for (let request = 1; request <= max; request += 1) assert.equal((await get('/api/limited')).statusCode, 200);
    const limited = await get('/api/limited');
    assert.equal(limited.statusCode, 429);
    assert.equal(limited.json().error, 'rate_limited');
    assert.equal(limited.headers['retry-after'], String(limited.json().params.retryAfterSeconds));
  });

  it('hide an unexpected error from the client and log it with its route', async () => {
    const response = await get('/api/broken?secret=1');
    assert.deepEqual(response.json(), { error: 'internal', message: 'An unexpected server error occurred.' });
    const entry = context.logs.listServer({ source: 'http' }, 1).items[0];
    assert.equal(entry.message, 'Unexpected error: It broke');
    assert.equal(entry.details.route, '/api/broken');
    assert.equal(JSON.stringify(entry).includes('secret'), false);
  });
});

describe('the health check (SRV-11)', () => {
  it('answers during a restore, without the database', async () => {
    assert.deepEqual((await get('/api/health')).json(), { status: 'ok' });
    await context.operation.run('restore', async () => {
      assert.deepEqual((await get('/api/health')).json(), { status: 'maintenance' });
    });
  });
});
