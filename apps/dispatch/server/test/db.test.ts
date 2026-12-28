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
  it('numbers migrations consecutively, after the one that became the core\'s', () => {
    assert.deepEqual(MIGRATIONS.map((migration) => migration.version), MIGRATIONS.map((_, index) => index + 2));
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
