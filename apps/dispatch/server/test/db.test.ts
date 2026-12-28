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
