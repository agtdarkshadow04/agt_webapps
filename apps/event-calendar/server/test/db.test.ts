import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import Database from 'better-sqlite3';
import { expectedTables, latestVersions, openMigrated, schemaVersions } from '@agt/core/server/schema';
import type { Db } from '@agt/core/server/sqlite';
import { closedAfterTests, makeZip } from '@agt/core/testing/server';
import { MIGRATIONS, SCHEMA } from '../db';
import { CSRF, PNG, createTestServer, multipart, setupAdmin } from './helpers';

const dir = mkdtempSync(path.join(tmpdir(), 'calendar-db-test-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const testServer = closedAfterTests(createTestServer);

const EARLIER = SCHEMA.earlier!.migrations;
const objects = (db: Db) => db.prepare('SELECT type, name, sql FROM sqlite_master ORDER BY type, name').all();
const [created, updated, synced] = ['2024-01-01T00:00:00.000Z', '2024-02-02T00:00:00.000Z', '2024-03-03T00:00:00.000Z'];
const id = (letter: string) => `${letter}0000000-0000-4000-8000-000000000001`;
const [PUBLIC, MEMBERS, ANONYMOUS, UNUSED, GONE] = ['a', 'b', 'c', 'd', 'e'].map(id);

const add = (db: Db, table: string, row: Record<string, unknown>) =>
  db.prepare(`INSERT INTO ${table} (${Object.keys(row).join(', ')}) VALUES (${Object.keys(row).map((column) => `@${column}`).join(', ')})`).run(row);

/** What every version of the schema can hold. Version 1 had fewer times. */
function fill(db: Db, version: number): void {
  const times = { created_at: created, updated_at: updated };
  const has = (table: string, column: string) => (db.pragma(`table_info(${table})`) as { name: string }[]).some(({ name }) => name === column);
  const timed = (table: string, row: Record<string, unknown>) =>
    add(db, table, { ...row, ...Object.fromEntries(Object.entries(times).filter(([column]) => has(table, column))) });

  for (const image of [PUBLIC, MEMBERS, ANONYMOUS, UNUSED, GONE]) {
    timed('images', { id: image, file_name: `${image}.png`, mime_type: 'image/png', size_bytes: PNG.length, sha256: createHash('sha256').update(PNG).digest('hex') });
  }
  if (version >= 3) {
    add(db, 'members', { id: id('1'), auth_source: 'local', username: 'ana', password_hash: 'a hash', role: 'Moderator', is_active: 1, ...times });
    add(db, 'members', { id: id('2'), auth_source: 'agt_iam', role: 'Editor', is_active: 1, iam_traveller_id: 'AGT-1001', iam_traveller_name: 'ana', iam_permission: 'SUBADMIN1', iam_synced_at: synced, ...times });
  }
  const event = {
    name: 'Kept', start_utc: '2026-09-10T10:00:00.000Z', end_utc: '2026-09-12T18:00:00.000Z', civilization: 'Hub', type: 'Race', description_md: 'Bring a **ship**.',
    galaxy: 'Euclid', region: 'Core', system: 'Athena', planet: null, portal_code: '0123456789AB', status: 'published', submitter_agt_username: null,
  };
  timed('events', { ...event, id: id('5'), legacy_id: 'C3D4', cover_image_id: PUBLIC });
  timed('events', { ...event, id: id('6'), legacy_id: null, cover_image_id: MEMBERS, status: 'pending', ...(version >= 3 && { submitted_by_member_id: id('2') }) });
  timed('events', { ...event, id: id('7'), legacy_id: null, cover_image_id: ANONYMOUS, status: 'rejected', submitter_agt_username: 'Visitor' });
  timed('events', { ...event, id: id('8'), legacy_id: null, cover_image_id: GONE, end_utc: null, status: 'unpublished' });
  add(db, 'event_links', { event_id: id('5'), position: 1, url: 'https://example.org/second' });
  add(db, 'event_links', { event_id: id('5'), position: 0, url: 'https://example.org/first' });
  timed('national_holidays', { id: id('9'), name: 'Founding day', civilization: 'Hub', date: '2020-07-01', type: 'Founding', published: 0 });
  timed('changelog', { id: id('f'), date: '2025-05-05', changes: 'Something new', published: 1 });
  timed('settings', { key: 'migration.maxZipBytes', value: '12345678' });
  timed('settings', { key: 'site.title', value: '"Our calendar"' });
}

/** A database as 3.x left it, at one of its schema versions. */
function oldDatabase(name: string, version = EARLIER.length): string {
  const file = path.join(dir, `${name}.sqlite`);
  const db = new Database(file);
  for (const migration of EARLIER.slice(0, version)) db.exec(migration.sql);
  db.pragma(`user_version = ${version}`);
  fill(db, version);
  db.close();
  return file;
}

const readUpload = (fileName: string) => (fileName.startsWith(GONE) ? null : PNG);

describe('the database', () => {
  it('has the full schema when it is new', () => {
    const db = openMigrated(path.join(dir, 'empty.sqlite'), SCHEMA);
    try {
      assert.deepEqual(MIGRATIONS.map(({ version }) => version), [4], "3.x's own had 1 to 3");
      assert.deepEqual(schemaVersions(db), latestVersions(SCHEMA));
      const present = (objects(db) as { type: string; name: string }[]).filter(({ type, name }) => type === 'table' && !name.startsWith('sqlite_'));
      assert.deepEqual(present.map(({ name }) => name), [...expectedTables(SCHEMA)].sort(), 'and lists every table');
    } finally {
      db.close();
    }
  });

  for (const version of [1, 2, 3]) {
    it(`of 3.x at schema version ${version} becomes the same as a new one, with its data`, () => {
      const fresh = openMigrated(':memory:', SCHEMA);
      const db = openMigrated(oldDatabase(`v${version}`, version), SCHEMA, { readUpload });
      try {
        assert.deepEqual(objects(db), objects(fresh));
        assert.deepEqual(schemaVersions(db), latestVersions(SCHEMA));
        assert.deepEqual(db.pragma('foreign_key_check'), []);
        const events = db.prepare('SELECT * FROM events ORDER BY id').all() as Record<string, unknown>[];
        assert.deepEqual(events.map(({ status, cover_image_id }) => [status, cover_image_id]),
          [['published', PUBLIC], ['pending', MEMBERS], ['rejected', ANONYMOUS], ['unpublished', null]]);
        const { created_at: at, updated_at: changed, ...event } = events[0];
        assert.deepEqual(event, {
          id: id('5'), legacy_id: 'C3D4', status: 'published', name: 'Kept', type: 'Race', civilization: 'Hub', start_utc: '2026-09-10T10:00:00.000Z',
          end_utc: '2026-09-12T18:00:00.000Z', description: 'Bring a **ship**.', links: '["https://example.org/first","https://example.org/second"]',
          cover_image_id: PUBLIC, galaxy: 'Euclid', region: 'Core', system: 'Athena', planet: null, portal_code: '0123456789AB',
          submitted_by_member_id: null, submitter_agt_username: null, version: 1,
        });
        assert.deepEqual([at, changed], [created, updated]);

        const uploads = db.prepare('SELECT id, uploader_type, uploaded_by, extension, width, height, unused_since IS NULL AS used FROM uploads ORDER BY id').all();
        const image = { extension: 'png', width: 1, height: 1, uploaded_by: null, used: 1 };
        assert.deepEqual(uploads, [
          { ...image, id: PUBLIC, uploader_type: 'admin' },
          version >= 3 ? { ...image, id: MEMBERS, uploader_type: 'member', uploaded_by: id('2') } : { ...image, id: MEMBERS, uploader_type: 'admin' },
          { ...image, id: ANONYMOUS, uploader_type: 'anonymous' },
          { ...image, id: UNUSED, uploader_type: 'admin', used: 0 },
        ]);
        assert.deepEqual(db.prepare('SELECT upload_id, target_type, target_id FROM upload_uses ORDER BY upload_id').raw().all(),
          [[PUBLIC, 'event', id('5')], [MEMBERS, 'event', id('6')], [ANONYMOUS, 'event', id('7')]]);
        assert.deepEqual(db.prepare('SELECT name, civilization, date, type, published FROM national_holidays').raw().all(), [['Founding day', 'Hub', '2020-07-01', 'Founding', 0]]);
        assert.deepEqual(db.prepare('SELECT date, changes, published FROM changelog').raw().all(), [['2025-05-05', 'Something new', 1]]);
        assert.deepEqual(db.prepare('SELECT key, value FROM settings ORDER BY key').raw().all(), [['backup.maxZipBytes', '12345678'], ['site.title', '"Our calendar"']]);
        assert.deepEqual(db.prepare('SELECT id, username, display_name, role FROM members ORDER BY id').raw().all(),
          version >= 3 ? [[id('1'), 'ana', 'ana (2)', 'Moderator'], [id('2'), null, 'ana', 'Editor']] : []);
        assert.deepEqual(db.prepare('SELECT member_id, traveller_id, permission, updated_at FROM agt_accounts').raw().all(),
          version >= 3 ? [[id('2'), 'AGT-1001', 'SUBADMIN1', synced]] : []);
      } finally {
        db.close();
        fresh.close();
      }
    });
  }

  it('comes from a backup of 3.x with its images', async () => {
    const server = await testServer();
    const headers = { cookie: await setupAdmin(server), ...CSRF };
    const file = oldDatabase('backup');
    const old = new Database(file);
    add(old, 'admin', { id: 1, username: 'old-admin', password_hash: `scrypt$32768$8$1$${Buffer.alloc(16).toString('base64')}$${Buffer.alloc(64).toString('base64')}`, created_at: created, updated_at: updated });
    old.prepare('DELETE FROM events WHERE id = ?').run(id('8'));
    old.prepare('DELETE FROM images WHERE id = ?').run(GONE);
    old.close();
    const files = [
      { name: 'database.sqlite', data: readFileSync(file) },
      ...[PUBLIC, MEMBERS, ANONYMOUS, UNUSED].map((image) => ({ name: `uploads/${image}.png`, data: PNG })),
    ];
    const manifest = {
      format: 'agt-event-calendar-backup', formatVersion: 1, appVersion: '3.1.0', schemaVersion: 3, createdAt: created,
      files: files.map(({ name, data }) => ({ path: name, size: data.length, sha256: createHash('sha256').update(data).digest('hex') })),
    };
    const zip = await makeZip(dir, 'old.zip', [{ name: 'manifest.json', data: JSON.stringify(manifest) }, ...files]);
    const body = multipart({ action: 'restore' }, [{ name: 'backup', fileName: 'backup.zip', contentType: 'application/zip', data: zip }]);
    const restored = await server.app.inject({ method: 'POST', url: '/api/admin/restore', payload: body.payload, headers: { ...headers, ...body.headers } });
    assert.equal(restored.statusCode, 200, restored.body);

    const event = (await server.app.inject('/api/events/c3d4')).json();
    assert.equal(event.id, id('5'));
    const cover = await server.app.inject(event.coverUrl);
    assert.deepEqual(cover.rawPayload, PNG);
    assert.equal((await server.app.inject(`/uploads/${MEMBERS}.png`)).statusCode, 404, 'the cover of a pending event stays hidden');
    assert.equal((await server.app.inject('/api/submissions/captcha')).statusCode, 200, 'the captcha has a key');
  });
});
