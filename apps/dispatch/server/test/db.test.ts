import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import Database from 'better-sqlite3';
import { expectedTables, latestVersions, schemaVersions } from '@agt/core/server/schema';
import type { Db } from '@agt/core/server/sqlite';
import { MIGRATIONS, SCHEMA, openDatabase } from '../db';

const dir = mkdtempSync(path.join(tmpdir(), 'dispatch-db-test-'));
after(() => rmSync(dir, { recursive: true, force: true }));

const EXPECTED_TABLES = expectedTables(SCHEMA);
const EARLIER = SCHEMA.earlier!.migrations;
const objects = (db: Db) => db.prepare('SELECT type, name, sql FROM sqlite_master ORDER BY type, name').all();

describe('database migrations', () => {
  it("keeps the numbers of 1.x's migrations, without those whose tables the core and the libraries have now", () => {
    assert.deepEqual(MIGRATIONS.map((migration) => migration.version), [3, 4, 5, 7, 8]);
    assert.deepEqual(EARLIER.map((migration) => migration.version), [1, 2, 3, 4, 5, 6, 7]);
  });

  it('creates the full schema on an empty database', () => {
    const db = openDatabase(path.join(dir, 'empty.sqlite'));
    try {
      assert.deepEqual(schemaVersions(db), latestVersions(SCHEMA));
      const present = (objects(db) as { type: string; name: string }[]).filter(({ type, name }) => type === 'table' && !/^(sqlite_|articles_fts_)/.test(name));
      assert.deepEqual(present.map(({ name }) => name), [...EXPECTED_TABLES].sort(), 'and lists every table');
    } finally {
      db.close();
    }
  });

  it('brings a 1.x database of every schema version to the schema of a new one, keeping its data', () => {
    const fresh = openDatabase(path.join(dir, 'fresh.sqlite'));
    const expected = objects(fresh);
    fresh.close();
    for (let from = 1; from <= EARLIER.length; from += 1) {
      const file = path.join(dir, `from-${from}.sqlite`);
      const old = new Database(file);
      for (const migration of EARLIER.slice(0, from)) old.exec(migration.sql);
      old.pragma(`user_version = ${from}`);
      old.prepare(`INSERT INTO settings (key, value, created_at, updated_at)
        VALUES ('site.title', '"Kept"', '2024-02-02T00:00:00.000Z', '2024-02-02T00:00:00.000Z')`).run();
      old.close();
      const db = openDatabase(file);
      try {
        assert.deepEqual(objects(db), expected);
        assert.deepEqual(schemaVersions(db), latestVersions(SCHEMA));
        assert.deepEqual(db.prepare('SELECT value FROM settings').get(), { value: '"Kept"' });
      } finally {
        db.close();
      }
    }
  });

  it("keeps a 1.x database's members, AGT accounts, sessions and what refers to them", () => {
    const file = path.join(dir, 'members.sqlite');
    const old = new Database(file);
    for (const migration of EARLIER) old.exec(migration.sql);
    old.pragma('user_version = 7');
    const [ana, atlas, article] = ['a0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000003'];
    const [created, updated, synced] = ['2024-01-01T00:00:00.000Z', '2024-02-02T00:00:00.000Z', '2024-03-03T00:00:00.000Z'];
    const add = old.prepare(`INSERT INTO members (id, auth_source, username, display_name, name_key, password_hash, role, security_level, is_active,
      iam_traveller_id, iam_traveller_name, iam_permission, iam_synced_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    add.run(ana, 'local', 'ana', 'Ana', 'ana', 'a hash', 'Chief Editor', 5, 1, null, null, null, null, created, updated);
    add.run(atlas, 'agt_iam', null, 'Atlas Walker', 'atlas walker', null, 'Reporter', 2, 0, 'AGT-1001', 'Atlas Walker', 'WRITE', synced, created, updated);
    old.prepare('INSERT INTO member_sessions VALUES (?, ?, 1, ?, ?)').run('token hash', ana, updated, created);
    const category = (old.prepare('SELECT id FROM categories LIMIT 1').get() as { id: string }).id;
    old.prepare(`INSERT INTO articles (id, status, author_id, author_name, title, body, release_date, category_id, suggested_level, created_at, updated_at)
      VALUES (?, 'draft', ?, 'Ana', 'Kept', '', '2024-01-01', ?, 0, ?, ?)`).run(article, ana, category, created, updated);
    old.close();

    const db = openDatabase(file);
    try {
      assert.deepEqual(db.prepare('SELECT * FROM members ORDER BY id').all(), [
        {
          id: ana, auth_source: 'local', username: 'ana', display_name: 'Ana', name_key: 'ana', password_hash: 'a hash', role: 'Chief Editor',
          security_level: 5, is_active: 1, created_at: created, updated_at: updated,
        },
        {
          id: atlas, auth_source: 'agt_iam', username: null, display_name: 'Atlas Walker', name_key: 'atlas walker', password_hash: null, role: 'Reporter',
          security_level: 2, is_active: 0, created_at: created, updated_at: updated,
        },
      ]);
      assert.deepEqual(db.prepare('SELECT * FROM agt_accounts').all(), [
        { member_id: atlas, traveller_id: 'AGT-1001', permission: 'WRITE', created_at: created, updated_at: synced },
      ]);
      assert.deepEqual(db.prepare('SELECT * FROM member_sessions').all(), [
        { token_hash: 'token hash', member_id: ana, remembered: 1, expires_at: updated, created_at: created },
      ]);
      assert.deepEqual(db.prepare('SELECT author_id FROM articles').get(), { author_id: ana });
      db.prepare('DELETE FROM members WHERE id = ?').run(ana);
      assert.deepEqual(db.prepare('SELECT author_id FROM articles').get(), { author_id: null }, 'the article still refers to the members table');
      assert.equal(db.prepare('SELECT * FROM temp.sqlite_master').all().length, 0);
    } finally {
      db.close();
    }
  });

  it("keeps a 1.x database's images, what uses them, and the covers that refer to them", () => {
    const file = path.join(dir, 'images.sqlite');
    const old = new Database(file);
    for (const migration of EARLIER) old.exec(migration.sql);
    old.pragma('user_version = 7');
    const [ana, article, used, unused] = ['a', 'c', 'd', 'e'].map((letter) => `${letter}0000000-0000-4000-8000-000000000001`);
    const [created, updated] = ['2024-01-01T00:00:00.000Z', '2024-02-02T00:00:00.000Z'];
    old.prepare(`INSERT INTO members (id, auth_source, username, display_name, name_key, password_hash, role, security_level, is_active, created_at, updated_at)
      VALUES (?, 'local', 'ana', 'Ana', 'ana', 'a hash', 'Reporter', 0, 1, ?, ?)`).run(ana, created, updated);
    const add = old.prepare(`INSERT INTO uploads (id, uploader_type, uploaded_by, mime_type, extension, size_bytes, sha256, width, height, unused_since, created_at, updated_at)
      VALUES (?, 'member', ?, 'image/png', 'png', 7, ?, 2, 3, ?, ?, ?)`);
    add.run(used, ana, 'f'.repeat(64), null, created, updated);
    add.run(unused, null, 'f'.repeat(64), updated, created, updated);
    const category = (old.prepare('SELECT id FROM categories LIMIT 1').get() as { id: string }).id;
    old.prepare(`INSERT INTO articles (id, status, author_id, author_name, title, body, release_date, category_id, suggested_level, cover_upload_id, created_at, updated_at)
      VALUES (?, 'draft', ?, 'Ana', 'Kept', '', '2024-01-01', ?, 0, ?, ?, ?)`).run(article, ana, category, used, created, updated);
    old.prepare("INSERT INTO upload_uses (upload_id, target_type, target_id, article_id, created_at, updated_at) VALUES (?, 'article', ?, ?, ?, ?)")
      .run(used, article, article, created, updated);
    old.close();

    const db = openDatabase(file);
    try {
      const row = {
        uploader_type: 'member', mime_type: 'image/png', extension: 'png', size_bytes: 7, sha256: 'f'.repeat(64), width: 2, height: 3,
        created_at: created, updated_at: updated,
      };
      assert.deepEqual(db.prepare('SELECT * FROM uploads ORDER BY id').all(), [
        { ...row, id: used, uploaded_by: ana, unused_since: null }, { ...row, id: unused, uploaded_by: null, unused_since: updated },
      ]);
      assert.deepEqual(db.prepare('SELECT * FROM upload_uses').all(),
        [{ upload_id: used, target_type: 'article', target_id: article, created_at: created, updated_at: updated }]);
      assert.throws(() => db.prepare('DELETE FROM uploads WHERE id = ?').run(used), /FOREIGN KEY/, 'the cover still refers to the uploads table');
      db.prepare('DELETE FROM members WHERE id = ?').run(ana);
      assert.equal((db.prepare('SELECT uploaded_by FROM uploads WHERE id = ?').get(used) as { uploaded_by: string | null }).uploaded_by, null);
      assert.equal(db.prepare('SELECT * FROM temp.sqlite_master').all().length, 0);
    } finally {
      db.close();
    }
  });

  it("keeps a 1.x database's proposed edits, and takes drafts of them", () => {
    const file = path.join(dir, 'revisions.sqlite');
    const old = new Database(file);
    for (const migration of EARLIER) old.exec(migration.sql);
    old.pragma('user_version = 7');
    const [article, decided, open] = ['a', 'b', 'c'].map((letter) => `${letter}0000000-0000-4000-8000-000000000001`);
    const [created, updated] = ['2024-01-01T00:00:00.000Z', '2024-02-02T00:00:00.000Z'];
    const category = (old.prepare('SELECT id FROM categories LIMIT 1').get() as { id: string }).id;
    old.prepare(`INSERT INTO articles (id, status, author_name, title, body, release_date, category_id, suggested_level, created_at, updated_at)
      VALUES (?, 'draft', 'Ana', 'Kept', '', '2024-01-01', ?, 0, ?, ?)`).run(article, category, created, updated);
    const add = `INSERT INTO article_revisions (id, article_id, author_id, author_name, content, status, base_version, version, created_at, updated_at)
      VALUES (?, ?, NULL, 'Ana', '{"title":"x"}', ?, 2, 3, ?, ?)`;
    old.prepare(add).run(decided, article, 'rejected', created, updated);
    old.prepare(add).run(open, article, 'submitted', created, updated);
    const before = old.prepare('SELECT * FROM article_revisions ORDER BY id').all();
    old.close();

    const db = openDatabase(file);
    try {
      assert.deepEqual(db.prepare('SELECT * FROM article_revisions ORDER BY id').all(), before);
      assert.throws(() => db.prepare(add).run('second', article, 'draft', created, updated), /UNIQUE/, 'one at a time');
      db.prepare("UPDATE article_revisions SET status = 'accepted' WHERE id = ?").run(open);
      db.prepare(add).run('second', article, 'draft', created, updated);
      db.prepare('DELETE FROM articles WHERE id = ?').run(article);
      assert.equal(db.prepare('SELECT * FROM article_revisions').all().length, 0, 'they go with their article');
    } finally {
      db.close();
    }
  });

  it("keeps a 1.x database's Discord messages, and announces no article again", () => {
    const file = path.join(dir, 'discord.sqlite');
    const old = new Database(file);
    for (const migration of EARLIER) old.exec(migration.sql);
    old.pragma('user_version = 7');
    const [article, announced, waiting] = ['a', 'b', 'c'].map((letter) => `${letter}0000000-0000-4000-8000-000000000001`);
    const [created, updated] = ['2024-01-01T00:00:00.000Z', '2024-02-02T00:00:00.000Z'];
    const category = (old.prepare('SELECT id FROM categories LIMIT 1').get() as { id: string }).id;
    old.prepare(`INSERT INTO articles (id, status, author_name, title, body, release_date, category_id, suggested_level, created_at, updated_at)
      VALUES (?, 'draft', 'Ana', 'Kept', '', '2024-01-01', ?, 0, ?, ?)`).run(article, category, created, updated);
    const add = old.prepare(`INSERT INTO discord_outbox (id, webhook, event, article_id, status, attempts, next_attempt_at, last_error, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    add.run(announced, 'announce', 'published', article, 'sent', 1, created, '', created, updated);
    add.run(waiting, 'staff', 'submitted', article, 'pending', 2, updated, 'http_500', created, updated);
    old.close();

    const db = openDatabase(file);
    try {
      const row = { subject_id: article, created_at: created, updated_at: updated };
      assert.deepEqual(db.prepare('SELECT * FROM discord_outbox ORDER BY id').all(), [
        { ...row, id: announced, webhook: 'announce', event: 'published', once: 1, status: 'sent', attempts: 1, next_attempt_at: created, last_error: '' },
        { ...row, id: waiting, webhook: 'staff', event: 'submitted', once: 0, status: 'pending', attempts: 2, next_attempt_at: updated, last_error: 'http_500' },
      ]);
      assert.throws(() => db.prepare(`INSERT INTO discord_outbox (id, webhook, event, subject_id, once, status, next_attempt_at, created_at, updated_at)
        VALUES ('again', 'announce', 'published', ?, 1, 'pending', '', '', '')`).run(article), /UNIQUE/);
      assert.equal(db.prepare('SELECT * FROM temp.sqlite_master').all().length, 0);
    } finally {
      db.close();
    }
  });

  it('uses STRICT tables with record timestamps (DATA-8)', () => {
    const db = openDatabase(path.join(dir, 'strict.sqlite'));
    try {
      for (const table of EXPECTED_TABLES) {
        // An FTS5 table is virtual: SQLite cannot make it STRICT, and it holds only copies of articles' text.
        if (table === 'articles_fts') continue;
        // Only how far each list of migrations has run.
        if (table === 'schema_owners') continue;
        const sql = (db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?").get(table) as { sql: string }).sql;
        assert.match(sql, /\) STRICT$/, `${table} is STRICT`);
        const columns = (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((column) => column.name);
        assert.ok(columns.includes('created_at'), `${table} has created_at`);
        // Session rows are created and deleted, never updated; article_events is an append-only history (DATA-8).
        if (!['sessions', 'member_sessions', 'article_events'].includes(table)) assert.ok(columns.includes('updated_at'), `${table} has updated_at`);
      }
    } finally {
      db.close();
    }
  });
});
