import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import Database from 'better-sqlite3';
import { expectedTables, latestVersions, openMigrated, schemaVersions } from '@agt/core/server/schema';
import type { Db } from '@agt/core/server/sqlite';
import { MIGRATIONS, SCHEMA } from '../db';

const dir = mkdtempSync(path.join(tmpdir(), 'htf-db-test-'));
after(() => rmSync(dir, { recursive: true, force: true }));

const EXPECTED_TABLES = expectedTables(SCHEMA);
const EARLIER = SCHEMA.earlier!.migrations;
const open = (file: string) => openMigrated(file, SCHEMA);
const objects = (db: Db) => db.prepare('SELECT type, name, sql FROM sqlite_master ORDER BY type, name').all();
const [created, updated, synced] = ['2024-01-01T00:00:00.000Z', '2024-02-02T00:00:00.000Z', '2024-03-03T00:00:00.000Z'];
const id = (letter: string) => `${letter}0000000-0000-4000-8000-000000000001`;

/** A database as 1.x left it, at one of its schema versions, with what `fill` puts in. */
function oldDatabase(name: string, fill: (db: Db) => void, version = EARLIER.length): string {
  const file = path.join(dir, `${name}.sqlite`);
  const db = new Database(file);
  db.pragma('foreign_keys = OFF');
  for (const migration of EARLIER.slice(0, version)) db.exec(migration.sql);
  db.pragma(`user_version = ${version}`);
  db.pragma('foreign_keys = ON');
  fill(db);
  db.close();
  return file;
}

function upgraded(file: string, check: (db: Db) => void): void {
  const db = open(file);
  try {
    check(db);
    assert.deepEqual(db.pragma('foreign_key_check'), []);
    assert.equal(db.prepare('SELECT * FROM temp.sqlite_master').all().length, 0);
  } finally {
    db.close();
  }
}

const addLog = (db: Db, logId: string, authorId: string | null = null) => db.prepare(`INSERT INTO logs (id, status, title, body, start_date, significance, event_type,
  galaxy, reporting_traveller, author_id, first_published_at, published_at, created_at, updated_at) VALUES (?, 'published', 'Kept', 'Text', '2024-01-01', 'Major', 'Base',
  'Hyades', 'Ana', ?, ?, ?, ?, ?)`).run(logId, authorId, created, created, created, updated);
const addMember = (db: Db, row: { id: string; source?: string; username: string | null; name: string; role?: string }) => db.prepare(`INSERT INTO members (id, auth_source, username,
  display_name, password_hash, role, is_active, iam_traveller_id, iam_traveller_name, iam_permission, iam_synced_at, created_at, updated_at)
  VALUES (@id, @source, @username, @name, @hash, @role, 1, @traveller, @travellerName, @permission, @synced, @created, @updated)`)
  .run({
    source: 'local', role: 'Traveller', created, updated, ...row,
    ...(row.source === 'agt_iam' ? { hash: null, traveller: 'AGT-1001', travellerName: row.name, permission: 'SUBADMIN1', synced } : { hash: 'a hash', traveller: null, travellerName: null, permission: null, synced: null }),
  });

describe('database migrations', () => {
  it("keeps the numbers of 1.x's migrations, without those whose tables the core and the libraries have now", () => {
    assert.deepEqual(MIGRATIONS.map((migration) => migration.version), [2, 3, 5, 6, 7, 9]);
    assert.deepEqual(EARLIER.map((migration) => migration.version), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it('creates the full schema on an empty database', () => {
    const db = open(path.join(dir, 'empty.sqlite'));
    try {
      assert.deepEqual(schemaVersions(db), latestVersions(SCHEMA));
      const present = (objects(db) as { type: string; name: string }[]).filter(({ type, name }) => type === 'table' && !/^(sqlite_|logs_fts_)/.test(name));
      assert.deepEqual(present.map(({ name }) => name), [...EXPECTED_TABLES].sort(), 'and lists every table');
    } finally {
      db.close();
    }
  });

  it('brings a 1.x database of every schema version to the schema of a new one, keeping its data', () => {
    const fresh = open(path.join(dir, 'fresh.sqlite'));
    const expected = objects(fresh);
    fresh.close();
    for (let from = 1; from <= EARLIER.length; from += 1) {
      const file = oldDatabase(`from-${from}`, (db) => {
        db.prepare("INSERT INTO settings (key, value, created_at, updated_at) VALUES ('site.title', '\"Kept\"', ?, ?)").run(created, created);
      }, from);
      upgraded(file, (db) => {
        assert.deepEqual(objects(db), expected, `from ${from}`);
        assert.deepEqual(schemaVersions(db), latestVersions(SCHEMA));
        assert.deepEqual(db.prepare('SELECT value FROM settings').get(), { value: '"Kept"' });
      });
    }
  });

  it("keeps a 1.x database's members, AGT accounts, sessions and what refers to them", () => {
    const [ana, atlas, twin, log] = ['a', 'b', 'c', 'd'].map(id);
    const long = 'A Traveller with a name that is far too long for a card';
    const file = oldDatabase('members', (db) => {
      addMember(db, { id: ana, username: 'ana', name: 'Atlas Walker', role: 'Manager' });
      addMember(db, { id: twin, username: 'twin', name: long });
      addMember(db, { id: atlas, source: 'agt_iam', username: null, name: 'Atlas Walker', role: 'Archivist' });
      db.prepare('INSERT INTO member_sessions (token_hash, member_id, expires_at, created_at) VALUES (?, ?, ?, ?)').run('token hash', ana, updated, created);
      addLog(db, log, ana);
    });
    upgraded(file, (db) => {
      const row = { security_level: 0, is_active: 1, created_at: created, updated_at: updated };
      assert.deepEqual(db.prepare('SELECT * FROM members ORDER BY id').all(), [
        // One name, twice in 1.x: the AGT member keeps it.
        { ...row, id: ana, auth_source: 'local', username: 'ana', display_name: 'Atlas Walker (2)', name_key: 'atlas walker (2)', password_hash: 'a hash', role: 'Manager' },
        { ...row, id: atlas, auth_source: 'agt_iam', username: null, display_name: 'Atlas Walker', name_key: 'atlas walker', password_hash: null, role: 'Archivist' },
        { ...row, id: twin, auth_source: 'local', username: 'twin', display_name: long.slice(0, 42).trim(), name_key: long.slice(0, 42).trim().toLowerCase(), password_hash: 'a hash', role: 'Traveller' },
      ]);
      assert.deepEqual(db.prepare('SELECT * FROM agt_accounts').all(),
        [{ member_id: atlas, traveller_id: 'AGT-1001', permission: 'SUBADMIN1', created_at: created, updated_at: synced }]);
      assert.deepEqual(db.prepare('SELECT * FROM member_sessions').all(),
        [{ token_hash: 'token hash', member_id: ana, remembered: 0, expires_at: updated, created_at: created }]);
      db.prepare('DELETE FROM members WHERE id = ?').run(ana);
      assert.deepEqual(db.prepare('SELECT author_id, title FROM logs').get(), { author_id: null, title: 'Kept' }, 'the log still refers to the members table');
    });
  });

  it("keeps a 1.x database's images, and finds what uses them", () => {
    const [ana, log, used, proposed, unused] = ['a', 'b', 'c', 'd', 'e'].map(id);
    const revision = id('f');
    const file = oldDatabase('images', (db) => {
      addMember(db, { id: ana, username: 'ana', name: 'Ana' });
      addLog(db, log, ana);
      for (const upload of [used, proposed, unused]) {
        db.prepare(`INSERT INTO uploads (id, owner_id, mime_type, extension, size, sha256, width, height, created_at, updated_at)
          VALUES (?, ?, 'image/png', 'png', 7, ?, 2, 3, ?, ?)`).run(upload, upload === unused ? null : ana, 'f'.repeat(64), created, updated);
      }
      db.prepare('INSERT INTO log_images (log_id, position, url, caption, credit, upload_id) VALUES (?, 1, ?, ?, ?, ?)').run(log, `/uploads/${used}.png`, 'A caption', '', used);
      const content = JSON.stringify({ images: [{ url: `/uploads/${proposed}.png`, caption: '', credit: '' }, { url: 'https://example.com/a.png', caption: '', credit: '' }] });
      const add = db.prepare(`INSERT INTO log_revisions (id, log_id, author_type, author_id, author_name, content, status, base_version, submitted_at, created_at, updated_at)
        VALUES (?, ?, 'member', ?, 'Ana', ?, ?, 1, ?, ?, ?)`);
      add.run(revision, log, ana, content, 'submitted', created, created, updated);
      add.run(id('9'), log, ana, JSON.stringify({ images: [{ url: `/uploads/${unused}.png`, caption: '', credit: '' }] }), 'rejected', created, created, updated);
    });
    upgraded(file, (db) => {
      const uploads = db.prepare('SELECT * FROM uploads ORDER BY id').all() as Record<string, unknown>[];
      assert.deepEqual(uploads[0], {
        id: used, uploader_type: 'member', uploaded_by: ana, mime_type: 'image/png', extension: 'png', size_bytes: 7, sha256: 'f'.repeat(64),
        width: 2, height: 3, unused_since: null, created_at: created, updated_at: updated,
      });
      assert.deepEqual(uploads.map((upload) => upload.unused_since === null), [true, true, false], 'the clean-up removes what nothing shows, a day later');
      assert.deepEqual(db.prepare('SELECT upload_id, target_type, target_id FROM upload_uses ORDER BY upload_id').all(), [
        { upload_id: used, target_type: 'log', target_id: log }, { upload_id: proposed, target_type: 'revision', target_id: revision },
      ]);
      assert.throws(() => db.prepare('DELETE FROM uploads WHERE id = ?').run(used), /FOREIGN KEY/, 'the log still refers to the uploads table');
    });
  });

  it("keeps a 1.x database's Discord announcements, so no log is announced again", () => {
    const [log, message] = ['a', 'b'].map(id);
    const file = oldDatabase('discord', (db) => {
      addLog(db, log);
      db.prepare(`INSERT INTO log_announcements (id, log_id, status, attempts, next_attempt_at, last_error, created_at, updated_at)
        VALUES (?, ?, 'sent', 1, ?, '', ?, ?)`).run(message, log, created, created, updated);
      db.prepare("INSERT INTO settings (key, value, created_at, updated_at) VALUES ('discord.enabled', 'true', ?, ?)").run(created, created);
    });
    upgraded(file, (db) => {
      assert.deepEqual(db.prepare('SELECT * FROM discord_outbox').all(), [{
        id: message, webhook: 'announce', event: 'published', subject_id: log, once: 1, status: 'sent', attempts: 1, next_attempt_at: created, last_error: '',
        created_at: created, updated_at: updated,
      }]);
      assert.deepEqual(db.prepare('SELECT key, value FROM settings').get(), { key: 'discord.announce.enabled', value: 'true' });
    });
  });

  it('uses STRICT tables, with timestamps in every table of records', () => {
    const db = open(path.join(dir, 'strict.sqlite'));
    try {
      // The search is a virtual table, and the parts of a log have the log's own times.
      const others = ['logs_fts', 'schema_owners', 'log_links', 'log_images', 'log_names'];
      for (const table of EXPECTED_TABLES) {
        if (table === 'logs_fts') continue;
        const { sql } = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?").get(table) as { sql: string };
        assert.match(sql, /\) STRICT$/, `${table} is STRICT`);
        if (others.includes(table)) continue;
        const columns = (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((column) => column.name);
        assert.ok(columns.includes('created_at'), `${table} has created_at`);
        // Sessions are created and deleted, never updated; log_events is a history.
        if (!['sessions', 'member_sessions', 'log_events'].includes(table)) assert.ok(columns.includes('updated_at'), `${table} has updated_at`);
      }
    } finally {
      db.close();
    }
  });
});
