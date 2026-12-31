import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { asOperationOwner } from '@agt/core/server/dataWrite';
import { closedAfterTests } from '@agt/core/testing/server';
import type { AdminChange, AdminEvent, AdminHoliday, EventContent } from '../../src/lib/events';
import { insertEvent } from '../repository/submissions';
import { CSRF, PNG, createMember, createTestServer, memberCookie, multipart, setupAdmin } from './helpers';
import type { TestServer } from './helpers';

const testServer = closedAfterTests(() => createTestServer());

const EVENT: EventContent = {
  name: 'Rally', type: 'Race', civilization: null, start: '2031-09-10T10:00:00.000Z', end: null, description: 'Come along.', links: [],
  galaxy: 'Euclid', region: 'Core', system: 'Athena', planet: null, portalCode: '0123456789AB', coverImageId: null,
};
const UNKNOWN = '0b6f3c1e-8a2d-4c7e-9f10-2a3b4c5d6e7f';

/** A server with the Admin signed in, and what they send. */
async function dashboard() {
  const server = await testServer();
  const cookie = await setupAdmin(server);
  const send = (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: object, headers: Record<string, string> = CSRF) =>
    server.app.inject({ method, url, ...(payload && { payload }), headers: { cookie, ...headers } });
  const add = (event: Partial<EventContent>, creator: Parameters<typeof insertEvent>[2] = { agtUsername: 'Ana' }) =>
    asOperationOwner(() => insertEvent(server.context.db, { ...EVENT, ...event }, creator));
  const upload = async (url: string, as: string) => {
    const body = multipart({}, [{ name: 'file', fileName: 'a.png', contentType: 'image/png', data: PNG }]);
    const response = await server.app.inject({ method: 'POST', url, payload: body.payload, headers: { ...body.headers, ...CSRF, cookie: as } });
    assert.equal(response.statusCode, 201, response.body);
    return response.json() as { id: string; url: string };
  };
  return { server, cookie, send, add, upload };
}
const lastAudit = ({ context }: TestServer) => context.logs.listAudit({}, 1).items[0];

it('the dashboard\'s routes are for the Admin only, with the CSRF header', async () => {
  const { server, send } = await dashboard();
  await createMember(server, { username: 'mod', displayName: 'Mo', role: 'Moderator' });
  const moderator = await memberCookie(server, 'mod');
  for (const path of ['events', 'holidays', 'changelog']) {
    for (const cookie of ['', moderator]) assert.equal((await server.app.inject({ url: `/api/admin/${path}`, headers: { cookie } })).statusCode, 401, path);
    assert.equal((await send('POST', `/api/admin/${path}`, {}, {})).statusCode, 403, path);
  }
});

describe('the Admin\'s events', () => {
  it('are on the calendar once they are published, without a member account', async () => {
    const { server, send } = await dashboard();
    const created = await send('POST', '/api/admin/events', EVENT);
    assert.equal(created.statusCode, 201, created.body);
    const event = created.json().event as AdminEvent;
    assert.deepEqual([event.status, event.submittedBy, event.agtUsername, event.actions], ['unpublished', null, null, ['edit', 'publish', 'delete']]);
    assert.deepEqual([lastAudit(server).actorType, lastAudit(server).details], ['admin', { name: 'Rally', cover: false }]);
    assert.equal((await server.app.inject(`/api/events/${event.id}`)).statusCode, 404);

    const published = (await send('POST', `/api/admin/events/${event.id}/publish`, { version: event.version })).json().event as AdminEvent;
    assert.deepEqual([published.status, published.actions], ['published', ['edit', 'unpublish', 'delete']]);
    assert.equal((await server.app.inject(`/api/events/${event.id}`)).statusCode, 200);

    const { version } = published;
    const edited = await send('PUT', `/api/admin/events/${event.id}`, { ...EVENT, name: 'Night Rally', version });
    assert.equal(edited.statusCode, 200, edited.body);
    assert.deepEqual([edited.json().event.name, edited.json().event.status, lastAudit(server).details], ['Night Rally', 'published', { name: 'Night Rally', changed: ['name'] }]);
    assert.equal((await send('PUT', `/api/admin/events/${event.id}`, { ...EVENT, version })).statusCode, 409);
    assert.equal((await send('DELETE', `/api/admin/events/${event.id}?version=${version}`)).statusCode, 409);
    assert.equal((await send('DELETE', `/api/admin/events/${event.id}?version=${version + 1}`)).statusCode, 204);
    assert.deepEqual(lastAudit(server).details, { name: 'Night Rally', status: 'published' });
    assert.equal((await send('GET', `/api/admin/events/${event.id}`)).statusCode, 404);
  });

  it('are checked as everyone\'s are', async () => {
    const { send } = await dashboard();
    const refused = await send('POST', '/api/admin/events', { ...EVENT, name: ' ', portalCode: 'nowhere' });
    assert.equal(refused.statusCode, 400);
    assert.deepEqual(refused.json().fields.map(({ field }: { field: string }) => field), ['name', 'portalCode']);
    for (const id of [UNKNOWN, 'nothing']) assert.equal((await send('GET', `/api/admin/events/${id}`)).statusCode, 404, id);
  });

  it('include those of visitors, with their AGT username, in every status', async () => {
    const { send, add } = await dashboard();
    const id = await add({ name: 'Visitor Rally' });
    const step = async (name: string, version: number) => send('POST', `/api/admin/events/${id}/${name}`, { version });
    const event = (await send('GET', `/api/admin/events/${id}`)).json() as AdminEvent;
    assert.deepEqual([event.agtUsername, event.actions], ['Ana', ['edit', 'publish', 'reject', 'delete']]);
    assert.equal((await step('unpublish', event.version)).statusCode, 409);
    const rejected = (await step('reject', event.version)).json().event as AdminEvent;
    assert.equal(rejected.status, 'rejected');
    const published = (await step('publish', rejected.version)).json().event as AdminEvent;
    assert.equal(published.status, 'published');
    assert.equal((await step('unpublish', published.version)).json().event.status, 'unpublished');
  });

  it('are listed by status and by words, page by page, with the number in each status', async () => {
    const { send, add } = await dashboard();
    for (const name of ['One', 'Two', '100% Three']) await add({ name });
    await add({ name: 'Mine', civilization: 'Two Moons' }, 'admin');
    const list = async (query: string) => (await send('GET', `/api/admin/events?${query}`)).json();
    const names = async (query: string) => (await list(query)).items.map(({ name }: AdminEvent) => name).sort();
    assert.deepEqual((await list('')).counts, { pending: 3, published: 0, unpublished: 1, rejected: 0 });
    assert.deepEqual(await names('status=unpublished'), ['Mine']);
    assert.deepEqual(await names('q=two'), ['Mine', 'Two']);
    assert.deepEqual(await names('q=two&status=pending'), ['Two']);
    assert.deepEqual(await names('q=%25'), ['100% Three']);
    const first = await list('limit=3');
    const second = await list(`limit=3&cursor=${first.nextCursor}`);
    assert.equal(new Set([...first.items, ...second.items].map(({ id }: AdminEvent) => id)).size, 4);
    assert.equal(second.nextCursor, null);
    assert.equal((await send('GET', '/api/admin/events?status=lost')).statusCode, 400);
  });

  it('show the Admin\'s own images and those they have, not another writer\'s', async () => {
    const { server, cookie, send, add, upload } = await dashboard();
    await createMember(server);
    const theirs = await upload('/api/member/uploads', await memberCookie(server, 'editor1'));
    const own = await upload('/api/admin/uploads', cookie);
    const refused = await send('POST', '/api/admin/events', { ...EVENT, coverImageId: theirs.id });
    assert.deepEqual(refused.json().fields.map(({ field, code }: { field: string; code: string }) => [field, code]), [['coverImageId', 'not_allowed']]);

    const id = await add({ description: `![a](${theirs.url})` });
    const changed = await send('PUT', `/api/admin/events/${id}`, { ...EVENT, description: `![a](${theirs.url})`, coverImageId: own.id, version: 1 });
    assert.equal(changed.statusCode, 200, changed.body);
    assert.equal(changed.json().event.coverUrl, own.url);
    const unused = () => server.context.db.prepare('SELECT count(*) FROM uploads WHERE unused_since IS NOT NULL').pluck().get();
    assert.equal(unused(), 0);
    assert.equal((await send('DELETE', `/api/admin/events/${id}?version=2`)).statusCode, 204);
    assert.equal(unused(), 2);
  });
});

describe('national holidays and the change log', () => {
  const lists = [
    {
      path: 'holidays', key: 'holiday', type: 'holiday', wrong: { name: '' }, field: 'name', change: { type: 'Festival' },
      content: { name: 'Founding Day', civilization: 'AGT', date: '2018-11-05', type: 'Anniversary', published: false },
      created: { name: 'Founding Day', published: false }, changed: { name: 'Founding Day', changed: ['type', 'published'] },
    },
    {
      path: 'changelog', key: 'entry', type: 'changelog', wrong: { date: '2026-02-30' }, field: 'date', change: { changes: 'New filters\nFixed links' },
      content: { date: '2026-03-04', changes: 'New filters', published: false },
      created: { date: '2026-03-04', published: false }, changed: { date: '2026-03-04', changed: ['changes', 'published'] },
    },
  ];
  for (const { path, key, type, wrong, field, change, content, created, changed } of lists) {
    it(`${path}: the Admin adds, publishes, changes and deletes one`, async () => {
      const { server, send } = await dashboard();
      const url = `/api/admin/${path}`;
      const everyone = async () => (await server.app.inject(`/api/${path}`)).json().items.length;
      const refused = await send('POST', url, { ...content, ...wrong });
      assert.deepEqual([refused.statusCode, refused.json().fields?.[0].field], [400, field]);

      const response = await send('POST', url, content);
      assert.equal(response.statusCode, 201, response.body);
      const item = response.json()[key] as AdminHoliday | AdminChange;
      assert.deepEqual(item, { ...content, id: item.id, version: 1 });
      assert.deepEqual([lastAudit(server).targetType, lastAudit(server).details], [type, created]);
      assert.equal(await everyone(), 0, 'it is not published yet');

      const after = { ...content, ...change, published: true };
      const replaced = await send('PUT', `${url}/${item.id}`, { ...after, version: 1 });
      assert.deepEqual(replaced.json()[key], { ...after, id: item.id, version: 2 }, replaced.body);
      assert.deepEqual(lastAudit(server).details, changed);
      assert.equal(await everyone(), 1);
      assert.deepEqual((await send('GET', url)).json(), { items: [replaced.json()[key]], nextCursor: null });

      assert.equal((await send('PUT', `${url}/${item.id}`, { ...after, version: 1 })).statusCode, 409);
      assert.equal((await send('DELETE', `${url}/${item.id}?version=1`)).statusCode, 409);
      for (const id of [UNKNOWN, 'nothing']) assert.equal((await send('PUT', `${url}/${id}`, { ...after, version: 1 })).statusCode, 404);
      assert.equal((await send('DELETE', `${url}/${item.id}?version=2`)).statusCode, 204);
      assert.equal((await send('DELETE', `${url}/${item.id}?version=2`)).statusCode, 404);
      assert.equal(await everyone(), 0);
    });
  }
});
