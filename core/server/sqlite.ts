/** Opening a SQLite file (DATA-5), and running one list of migrations. `schema.ts` has the lists of an app's database. */
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import type { Database as SqliteDatabase } from 'better-sqlite3';

export type Db = SqliteDatabase;

export interface Migration {
  version: number;
  name: string;
  sql: string;
  /**
   * For one that puts a rebuilt table in the place of one that others refer to: dropping the old table must not touch
   * their rows. Every reference is checked before it is kept.
   */
  foreignKeysOff?: boolean;
}

export function schemaVersion(db: Db): number {
  return db.pragma('user_version', { simple: true }) as number;
}

/** Called for every migration applied, so the server log can record it. */
export type OnMigration = (migration: Migration) => void;

/** Runs `work` without foreign keys, whose rules SQLite would apply to the rows of a dropped table. */
export function withoutForeignKeys(db: Db, work: () => void): void {
  // SQLite ignores this setting inside a transaction, so `work` starts its own.
  const before = db.pragma('foreign_keys', { simple: true }) as number;
  db.pragma('foreign_keys = OFF');
  try {
    work();
  } finally {
    db.pragma(`foreign_keys = ${before}`);
  }
}

/** Throws, inside the transaction of a change made without foreign keys, if a row refers to one that is gone. */
export function checkReferences(db: Db): void {
  const broken = db.pragma('foreign_key_check') as { table: string }[];
  if (broken.length > 0) throw new Error(`The upgrade left ${broken.length} broken reference(s), the first in ${broken[0].table}. Nothing was changed.`);
}

/** Runs one migration, and `record` to note its number, in one transaction. */
export function applyMigration(db: Db, migration: Migration, record: () => void): void {
  const run = db.transaction(() => {
    db.exec(migration.sql);
    if (migration.foreignKeysOff) checkReferences(db);
    record();
  });
  if (migration.foreignKeysOff) withoutForeignKeys(db, run);
  else run();
}

/** Runs pending migrations, each in its own transaction, and records the version in `PRAGMA user_version`. */
export function runMigrations(db: Db, migrations: Migration[], onApplied?: OnMigration, label = 'Database'): number {
  const current = schemaVersion(db);
  const latest = migrations[migrations.length - 1].version;
  if (current > latest) {
    throw new Error(`${label} schema version ${current} is newer than this application supports (${latest}).`);
  }
  for (const migration of migrations) {
    if (migration.version <= current) continue;
    applyMigration(db, migration, () => db.pragma(`user_version = ${migration.version}`));
    onApplied?.(migration);
  }
  return schemaVersion(db);
}

/** Opens a SQLite file with the standard pragmas (DATA-5). */
export function openSqlite(file: string, options: { readonly?: boolean } = {}): Db {
  if (!options.readonly) mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file, { readonly: options.readonly ?? false, fileMustExist: options.readonly ?? false });
  db.pragma('busy_timeout = 5000');
  db.pragma('foreign_keys = ON');
  if (!options.readonly) db.pragma('journal_mode = WAL');
  return db;
}

/** The expected tables a database lacks. */
export function missingTables(db: Db, expected: string[]): string[] {
  const present = new Set(
    (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((row) => row.name),
  );
  return expected.filter((table) => !present.has(table));
}
