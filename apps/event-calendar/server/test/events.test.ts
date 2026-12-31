import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { describe, it } from 'node:test';
import { asOperationOwner } from '@agt/core/server/dataWrite';
import { closedAfterTests } from '@agt/core/testing/server';
import { recordImageUses } from '@agt/core/server/repository/uploads';
import type { EventStatus } from '../../src/lib/events';
import { EVENT } from '../repository';
import { CSRF, PNG, createMember, createTestServer, memberCookie, multipart, setupAdmin } from './helpers';
import type { TestServer } from './helpers';

const testServer = closedAfterTests(createTestServer);

interface Seed { name: string; start: string; status?: EventStatus; legacyId?: string; cover?: string | null; links?: string[] }

function addEvent(server: TestServer, { name, start, status = 'published', legacyId, cover = null, links = [] }: Seed): string {
  const id = randomUUID();
  const now = new Date().toISOString();
  asOperationOwner(() => {
    server.context.db.prepare(`INSERT INTO events (id, legacy_id, status, name, type, start_utc, description, links, cover_image_id, galaxy, region, system, portal_code, created_at, updated_at)
      VALUES (@id, @legacyId, @status, @name, 'Race', @start, 'Text', @links, @cover, 'Euclid', 'Core', 'Athena', '0123456789AB', @now, @now)`)
      .run({ id, legacyId: legacyId ?? null, status, name, start, links: JSON.stringify(links), cover, now });
    recordImageUses(server.context.db, { targetType: EVENT, targetId: id }, cover ? [cover] : []);
  });
  return id;
}

async function upload(server: TestServer, cookie: string) {
  const { payload, headers } = multipart({}, [{ name: 'file', fileName: 'cover.png', contentType: 'image/png', data: PNG }]);
  const response = await server.app.inject({ method: 'POST', url: '/api/member/uploads', payload, headers: { ...headers, ...CSRF, cookie } });
  assert.equal(response.statusCode, 201, response.body);
  return response.json() as { id: string; url: string };
}

const HIDDEN: EventStatus[] = ['unpublished', 'pending', 'rejected'];

describe('the calendar\'s events', () => {
  it('are listed in order of their start and then their name, only the published ones and without their texts', async () => {
    const server = await testServer();
    for (const name of ['Later', 'Also later', 'Much later', 'Even later']) addEvent(server, { name, start: '2026-10-01T00:00:00.000Z' });
    const first = addEvent(server, { name: 'Sooner', start: '2026-09-01T00:00:00.000Z', legacyId: 'C3D4' });
    for (const status of HIDDEN) addEvent(server, { name: status, start: '2026-09-02T00:00:00.000Z', status });
    const { items } = (await server.app.inject('/api/events')).json();
    assert.deepEqual(items.map(({ name }: { name: string }) => name), ['Sooner', 'Also later', 'Even later', 'Later', 'Much later']);
    assert.deepEqual(items[0], {
      id: first, legacyId: 'C3D4', name: 'Sooner', type: 'Race', civilization: null, start: '2026-09-01T00:00:00.000Z', end: null,
      galaxy: 'Euclid', region: 'Core', system: 'Athena', planet: null, portalCode: '0123456789AB',
    });
  });

  it('are found by their ID and by an old link\'s, unless they are not published', async () => {
    const server = await testServer();
    const id = addEvent(server, { name: 'Here', start: '2026-09-01T00:00:00.000Z', legacyId: 'C3D4', links: ['https://example.org/'] });
    for (const known of [id, id.toUpperCase(), 'C3D4', 'c3d4']) {
      const response = await server.app.inject(`/api/events/${known}`);
      assert.equal(response.statusCode, 200, known);
      const event = response.json();
      assert.deepEqual([event.id, event.description, event.links, event.coverUrl], [id, 'Text', ['https://example.org/'], null]);
      for (const secret of ['status', 'submitterAgtUsername', 'submittedBy']) assert.equal(secret in event, false, secret);
    }
    const hidden = HIDDEN.map((status) => addEvent(server, { name: status, start: '2026-09-01T00:00:00.000Z', status }));
    for (const unknown of [...hidden, randomUUID(), 'FFFF', 'Here', '%25']) {
      const response = await server.app.inject(`/api/events/${unknown}`);
      assert.deepEqual([response.statusCode, response.json().error], [404, 'not_found'], unknown);
    }
  });

  it('show their covers to everyone once they are published, and an image that is deleted leaves them', async () => {
    const server = await testServer();
    const admin = { cookie: await setupAdmin(server), ...CSRF };
    await createMember(server);
    const cookie = await memberCookie(server, 'editor1');
    const image = await upload(server, cookie);
    const pending = addEvent(server, { name: 'Pending', start: '2026-09-01T00:00:00.000Z', status: 'pending', cover: image.id });
    assert.equal((await server.app.inject(image.url)).statusCode, 404);
    assert.equal((await server.app.inject({ url: image.url, headers: { cookie } })).statusCode, 200, 'its uploader');
    const published = addEvent(server, { name: 'Published', start: '2026-09-01T00:00:00.000Z', cover: image.id });
    assert.equal((await server.app.inject(image.url)).statusCode, 200);
    assert.equal((await server.app.inject(`/api/events/${published}`)).json().coverUrl, image.url);

    const deleted = await server.app.inject({ method: 'DELETE', url: `/api/admin/images/${image.id}`, headers: admin });
    assert.equal(deleted.statusCode, 204, deleted.body);
    assert.equal((await server.app.inject(`/api/events/${published}`)).json().coverUrl, null);
    assert.deepEqual(server.context.db.prepare('SELECT cover_image_id, version FROM events WHERE id = ?').raw().get(pending), [null, 2]);
  });

  it('come back with a backup, covers included', async () => {
    const server = await testServer();
    const headers = { cookie: await setupAdmin(server), ...CSRF };
    await createMember(server);
    const image = await upload(server, await memberCookie(server, 'editor1'));
    const id = addEvent(server, { name: 'Kept', start: '2026-09-01T00:00:00.000Z', cover: image.id });
    const backup = await server.app.inject({ url: '/api/admin/backup', headers });
    assert.equal(backup.statusCode, 200);
    await server.app.inject({ method: 'DELETE', url: `/api/admin/images/${image.id}`, headers });
    addEvent(server, { name: 'Too late', start: '2026-09-01T00:00:00.000Z' });

    const body = multipart({ action: 'restore' }, [{ name: 'backup', fileName: 'backup.zip', contentType: 'application/zip', data: backup.rawPayload }]);
    const restored = await server.app.inject({ method: 'POST', url: '/api/admin/restore', payload: body.payload, headers: { ...headers, ...body.headers } });
    assert.equal(restored.statusCode, 200, restored.body);
    assert.deepEqual((await server.app.inject('/api/events')).json().items.map(({ name }: { name: string }) => name), ['Kept']);
    assert.equal((await server.app.inject(`/api/events/${id}`)).json().coverUrl, image.url);
    assert.equal((await server.app.inject(image.url)).statusCode, 200);
  });
});

describe('the other public lists', () => {
  const add = (server: TestServer, table: string, rows: Record<string, unknown>[]) => asOperationOwner(() => {
    const now = new Date().toISOString();
    for (const values of rows) {
      const row: Record<string, unknown> = { id: randomUUID(), published: 1, created_at: now, updated_at: now, ...values };
      server.context.db.prepare(`INSERT INTO ${table} (${Object.keys(row).join()}) VALUES (${Object.keys(row).map((key) => `@${key}`).join()})`).run(row);
    }
  });

  it('are the published holidays, through the year whatever year they began', async () => {
    const server = await testServer();
    add(server, 'national_holidays', [
      { name: 'Founding Day', civilization: 'AGT', date: '2018-11-05', type: 'Anniversary' },
      { name: 'Launch Day', civilization: 'Galactic Hub', date: '2021-02-28', type: 'Anniversary' },
      { name: 'Secret Day', civilization: 'AGT', date: '2020-01-01', type: 'Party', published: 0 },
    ]);
    const { items, nextCursor } = (await server.app.inject('/api/holidays')).json();
    assert.deepEqual(items.map(({ name }: { name: string }) => name), ['Launch Day', 'Founding Day']);
    assert.deepEqual({ ...items[0], id: '' }, { id: '', name: 'Launch Day', civilization: 'Galactic Hub', date: '2021-02-28', type: 'Anniversary' });
    assert.equal(nextCursor, null);
  });

  it('are the published changes, the newest first, each one by itself', async () => {
    const server = await testServer();
    add(server, 'changelog', [
      { date: '2025-01-02', changes: 'Older' },
      { date: '2026-03-04', changes: 'New filters, faster months\n\n, Fixed links ' },
      { date: '2026-05-06', changes: 'Not yet', published: 0 },
    ]);
    const { items } = (await server.app.inject('/api/changelog')).json();
    assert.deepEqual(items.map(({ date, changes }: { date: string; changes: string[] }) => [date, changes]),
      [['2026-03-04', ['New filters', 'faster months', 'Fixed links']], ['2025-01-02', ['Older']]]);
  });
});
