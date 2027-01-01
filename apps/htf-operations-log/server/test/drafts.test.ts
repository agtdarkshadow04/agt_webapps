/** Private drafts: what a member has written and not saved yet in a log that others already have. */
import assert from 'node:assert/strict';
import { it } from 'node:test';
import type { Draft } from '@agt/core/lib/drafts';
import type { MemberRole } from '@agt/core/lib/members';
import { closedAfterTests } from '@agt/core/testing/server';
import type { LogDraft } from '../../src/lib/logForm';
import { emptyLog } from '../../src/lib/logInput';
import type { LogContent, ManagedLogDetails } from '../../src/lib/logs';
import { CSRF, PNG, createMember, createTestServer, memberCookie, multipart } from './helpers';

const start = closedAfterTests(createTestServer);
const text: LogContent = {
  ...emptyLog('2026-06-20'), title: 'HTF Alba Research Academy', body: 'The academy opened.', significance: 'Low', eventType: 'Base', reportingTraveller: 'Tess',
};

async function world() {
  const test = await start();
  const cookies: Record<string, string> = {};
  for (const [username, displayName, role] of [['tess', 'Tess', 'Traveller'], ['ola', 'Ola', 'Traveller'], ['arch', 'Arch', 'Archivist'], ['mona', 'Mona', 'Manager']] as [string, string, MemberRole][]) {
    await createMember(test, { username, displayName, role });
    cookies[username] = await memberCookie(test, username);
  }
  const call = (who: string, method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, payload?: object) =>
    test.app.inject({ method, url: `/api/member${path}`, headers: { ...CSRF, cookie: cookies[who] }, ...(payload && { payload }) });
  const ok = async <Body>(answer: ReturnType<typeof call>): Promise<Body> => {
    const { statusCode, body, json } = await answer;
    assert.ok(statusCode < 300, body);
    return json() as Body;
  };
  const write = async (who: string, method: 'POST' | 'PUT', path: string, payload: object) => (await ok<{ log: ManagedLogDetails }>(call(who, method, `/logs${path}`, payload))).log;
  const get = (who: string, id: string) => ok<ManagedLogDetails>(call(who, 'GET', `/logs/${id}`));
  const drafts = async (who: string) => (await ok<{ items: Draft[] }>(call(who, 'GET', '/drafts'))).items;
  const keep = (who: string, log: ManagedLogDetails, changes: Partial<LogDraft> = {}) => call(who, 'POST', '/drafts', {
    content: { ...text, proposalVersion: log.proposal?.version ?? 0, ...changes }, target: { id: log.id, version: log.version },
  });
  const kept = async (...args: Parameters<typeof keep>) => {
    const { draft } = await ok<{ draft: Draft }>(keep(...args));
    return { id: draft.id, version: draft.version };
  };
  const submitted = async () => {
    const { id, version } = await write('tess', 'POST', '', text);
    return write('tess', 'POST', `/${id}/submit`, { version });
  };
  const published = async () => {
    const { id, version } = await submitted();
    return write('arch', 'POST', `/${id}/publish`, { version });
  };
  return { test, cookies, call, ok, write, get, drafts, keep, kept, submitted, published };
}

it('a Manager’s change is theirs alone until they save it', async () => {
  const { test, cookies, call, ok, write, get, drafts, kept, published } = await world();
  const log = await published();
  const form = multipart({}, [{ name: 'file', fileName: 'map.png', contentType: 'image/png', data: PNG }]);
  const upload = (await test.app.inject({ method: 'POST', url: '/api/member/uploads', headers: { ...CSRF, cookie: cookies.mona, ...form.headers }, payload: form.payload })).json() as { id: string; url: string };
  const isUsed = () => test.context.db.prepare('SELECT unused_since IS NULL FROM uploads WHERE id = ?').pluck().get(upload.id) === 1;
  assert.equal(isUsed(), false);
  const changes = { body: 'The academy closed.', links: ['', 'not yet'], images: [{ url: upload.url, caption: 'The map', credit: '' }] };
  const draft = await kept('mona', log, changes);
  assert.ok(isUsed(), 'an image that only the draft shows');

  assert.equal((await test.app.inject({ url: `/api/logs/${log.id}` })).json().body, text.body);
  const seen = await get('arch', log.id);
  assert.equal(seen.version, log.version);
  assert.equal(JSON.stringify(seen).includes('closed'), false);
  assert.deepEqual(await drafts('arch'), []);
  assert.equal((await call('arch', 'GET', `/drafts/${draft.id}`)).statusCode, 404);
  assert.deepEqual((await ok<Draft>(call('mona', 'GET', `/drafts/${draft.id}`))).content, { ...text, proposalVersion: 0, ...changes }, 'as typed, unfinished links included');

  const save = { ...text, ...changes, links: [], draft };
  const stale = await call('mona', 'PUT', `/logs/${log.id}`, { ...save, version: log.version + 1 });
  assert.equal(stale.json().error, 'conflict');
  assert.equal((await drafts('mona')).length, 1, 'a refused save leaves the draft');
  assert.equal((await write('mona', 'PUT', `/${log.id}`, { ...save, version: log.version })).body, changes.body);
  assert.deepEqual(await drafts('mona'), []);
  assert.ok(isUsed());
});

it('a proposed change is its writer’s alone until they submit it', async () => {
  const { call, write, get, drafts, kept, published } = await world();
  const log = await published();
  const body = 'The academy moved.';
  const draft = await kept('tess', log, { body });
  assert.equal((await get('arch', log.id)).proposal, null);

  const unchanged = await call('tess', 'PUT', `/logs/${log.id}/proposal`, { ...text, version: log.version, proposalVersion: null, draft });
  assert.equal(unchanged.json().fields[0].code, 'unchanged');
  assert.equal((await drafts('tess')).length, 1);
  const proposed = await write('tess', 'PUT', `/${log.id}/proposal`, { ...text, body, version: log.version, proposalVersion: null, draft });
  assert.equal(proposed.proposal?.content.body, body);
  assert.deepEqual(await drafts('tess'), []);

  // A Manager writes on while the proposal waits, but cannot save.
  const waiting = await kept('mona', proposed, { body: 'The academy burned.' });
  const refused = await call('mona', 'PUT', `/logs/${log.id}`, { ...text, body: 'The academy burned.', version: log.version, draft: waiting });
  assert.equal(refused.json().error, 'revision_open');
  assert.equal((await drafts('mona')).length, 1);
});

it('only who may change a log has a draft of it, until the log is deleted', async () => {
  const { call, drafts, keep, submitted, published } = await world();
  const waiting = await submitted();
  assert.equal((await keep('ola', waiting)).statusCode, 404);
  assert.equal((await keep('arch', waiting)).statusCode, 201);
  const log = await published();
  assert.equal((await keep('ola', log)).statusCode, 404);
  assert.equal((await keep('tess', log)).statusCode, 201);
  assert.equal((await call('arch', 'DELETE', `/logs/${log.id}?version=${log.version}`)).statusCode, 204);
  assert.deepEqual(await drafts('tess'), []);
  assert.equal((await drafts('arch')).length, 1, 'the draft of the other log');
});
