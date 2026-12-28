import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { openSqlite, runMigrations, schemaVersion } from '../server/sqlite';
import type { Migration } from '../server/sqlite';

const MIGRATIONS: Migration[] = [
  { version: 1, name: '0001_a', sql: 'CREATE TABLE a (id TEXT) STRICT' },
  { version: 2, name: '0002_b', sql: 'CREATE TABLE b (id TEXT) STRICT' },
];

describe('SQLite migrations', () => {
  it('applies only the pending migrations and reports each one', () => {
    const db = openSqlite(':memory:');
    const applied: string[] = [];
    assert.equal(runMigrations(db, MIGRATIONS.slice(0, 1)), 1);
    assert.equal(runMigrations(db, MIGRATIONS, (migration) => applied.push(migration.name)), 2);
    assert.deepEqual(applied, ['0002_b']);
    db.close();
  });

  it('undoes a migration that fails and keeps the version before it', () => {
    const db = openSqlite(':memory:');
    const broken = [MIGRATIONS[0], { version: 2, name: '0002_broken', sql: 'CREATE TABLE b (id TEXT); SELECT nonsense;' }];
    assert.throws(() => runMigrations(db, broken));
    assert.equal(schemaVersion(db), 1);
    assert.equal(db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE name = 'b'").pluck().get(), 0);
    db.close();
  });

  it('refuses a newer schema', () => {
    const db = openSqlite(':memory:');
    db.pragma('user_version = 3');
    assert.throws(() => runMigrations(db, MIGRATIONS, undefined, 'Log store'), /^Error: Log store schema version 3 is newer than this application supports \(2\)\.$/);
    db.close();
  });
});
