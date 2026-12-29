/** The dashboard's Operations logs tab, through its routes. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { closedAfterTests } from '@agt/core/testing/server';
import type { AdminLogPage, ManagedLogDetails } from '../../src/lib/logs';
import { CSRF, createMember, createTestServer, memberCookie, sampleLog, seedLog, setupAdmin } from './helpers';

const start = closedAfterTests(createTestServer);

async function world() {
  const test = await start();
  const admin = await setupAdmin(test);
  const { id: authorId } = await createMember(test);
  const member = await memberCookie(test, 'traveller1');
  const call = (method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, payload?: object, headers: Record<string, string> = { ...CSRF, cookie: admin }) =>
    test.app.inject({ method, url: `/api/admin/operations-logs${path}`, headers, ...(payload ? { payload } : {}) });
  const list = async (query = '') => {
    const answer = await call('GET', query);
    assert.equal(answer.statusCode, 200, answer.body);
    return answer.json() as AdminLogPage;
  };
  const get = async (id: string) => (await call('GET', `/${id}`)).json() as ManagedLogDetails;
  const step = async (log: ManagedLogDetails, name: string, note?: string) => {
    const answer = await call('POST', `/${log.id}/${name}`, { version: log.version, ...(note === undefined ? {} : { note }) });
    assert.equal(answer.statusCode, 200, answer.body);
    return (answer.json() as { log: ManagedLogDetails }).log;
  };
  const seed = (status: 'draft' | 'submitted' | 'published' | 'rejected', title: string) =>
    seedLog(test, { title, status, authorId, publishedAt: status === 'published' ? '2026-06-24T12:00:00.000Z' : null });
  return { test, member, call, list, get, step, seed };
}

describe('the Admin’s list', () => {
  it('has every log but the drafts, which it only counts, and filters by status', async () => {
    const { test, member, list, seed } = await world();
    seed('draft', 'Mine alone');
    const published = seed('published', 'Public');
    seed('submitted', 'Waiting');
    seed('rejected', 'No');
    // A proposed change waits for review too.
    const { sortKey: _sortKey, status: _status, submittedAt: _submittedAt, publishedAt: _publishedAt, ...content } = sampleLog({ title: 'Public', body: 'Better.', images: [] });
    const proposed = await test.app.inject({
      method: 'PUT', url: `/api/member/logs/${published}/proposal`, headers: { ...CSRF, cookie: member }, payload: { version: 1, proposalVersion: null, ...content },
    });
    assert.equal(proposed.statusCode, 200, proposed.body);

    const all = await list();
    assert.deepEqual(all.items.map(({ title }) => title).sort(), ['No', 'Public', 'Waiting']);
    assert.deepEqual(all.counts, { any: 3, draft: 1, submitted: 2, changes_requested: 0, published: 1, rejected: 1, unpublished: 0 });
    assert.equal((await list('?status=any')).total, 3);
    for (const status of ['submitted', 'changes_requested', 'published', 'rejected', 'unpublished'] as const) {
      assert.equal((await list(`?status=${status}`)).total, all.counts[status], status);
    }
    assert.equal((await list('?status=draft')).total, 0);
    const first = await list('?limit=2');
    assert.equal((await list(`?limit=2&cursor=${first.nextCursor}`)).items.length, 1);
  });

  it('is the Admin’s alone, and a draft stays its author’s', async () => {
    const { member, call, seed } = await world();
    const id = seed('submitted', 'Waiting');
    const draft = seed('draft', 'Mine alone');
    for (const headers of [CSRF, { ...CSRF, cookie: member }]) {
      for (const answer of [call('GET', '', undefined, headers), call('GET', `/${id}`, undefined, headers), call('POST', `/${id}/publish`, { version: 1 }, headers),
        call('DELETE', `/${id}?version=1`, undefined, headers)]) assert.equal((await answer).statusCode, 401);
    }
    assert.equal((await call('GET', `/${draft}`)).statusCode, 404);
    assert.equal((await call('DELETE', `/${draft}?version=1`)).statusCode, 404);
    assert.equal((await call('GET', '?status=nonsense')).statusCode, 400);
  });
});

describe('the Admin’s review', () => {
  it('takes a log through every step, under the Admin’s name', async () => {
    const { test, call, get, step, seed } = await world();
    const id = seed('submitted', 'Waiting');
    let log = await get(id);
    assert.deepEqual(log.actions, ['publish', 'requestChanges', 'reject', 'delete']);
    assert.equal((await call('POST', `/${id}/request-changes`, { version: log.version, note: ' ' })).statusCode, 400);
    log = await step(log, 'publish');
    assert.deepEqual(log.actions, ['unpublish', 'delete']);
    assert.equal((await test.app.inject({ method: 'GET', url: `/api/logs/${id}` })).statusCode, 200);
    log = await step(log, 'unpublish', 'The date is wrong.');
    assert.deepEqual(log.events.map(({ actorName, action, note }) => [actorName, action, note]), [['admin', 'published', ''], ['admin', 'unpublished', 'The date is wrong.']]);
    assert.equal((await call('POST', `/${id}/publish`, { version: 1 })).statusCode, 409);
    assert.equal((await call('DELETE', `/${id}?version=${log.version}`)).statusCode, 204);
    assert.equal((await call('GET', `/${id}`)).statusCode, 404);

    const back = await step(await get(seed('submitted', 'Again')), 'request-changes', 'More, please.');
    assert.equal((await step(back, 'reject')).status, 'rejected');
    const audit = test.context.logs.listAudit({}, 100).items;
    assert.deepEqual(audit.find(({ action }) => action === 'adminUnpublishLog')!.details, { status: 'unpublished', noted: true });
    assert.equal(JSON.stringify(audit).includes('More, please.'), false);
  });

  it('never edits a log, and leaves the proposed changes to the Archivists', async () => {
    const { call, get, seed } = await world();
    const log = await get(seed('published', 'Public'));
    for (const [method, path] of [['PUT', ''], ['PUT', '/proposal'], ['POST', '/submit'], ['POST', '/proposal/accept']] as const) {
      assert.equal((await call(method, `/${log.id}${path}`, { version: log.version })).statusCode, 404, `${method} ${path}`);
    }
  });
});
