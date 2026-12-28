/** Opening a SQLite file and migrating it: the same for an app's database and the log store (DATA-3, DATA-5). */
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import type { Database as SqliteDatabase } from 'better-sqlite3';

export type Db = SqliteDatabase;

export interface Migration { version: number; name: string; sql: string }

export function schemaVersion(db: Db): number {
  return db.pragma('user_version', { simple: true }) as number;
}

/** Called for every migration applied, so the server log can record it. */
export type OnMigration = (migration: Migration) => void;

/** Runs pending migrations, each in its own transaction, and records the version in `PRAGMA user_version`. */
export function runMigrations(db: Db, migrations: Migration[], onApplied?: OnMigration, label = 'Database'): number {
  const current = schemaVersion(db);
  const latest = migrations[migrations.length - 1].version;
  if (current > latest) {
    throw new Error(`${label} schema version ${current} is newer than this application supports (${latest}).`);
  }
  for (const migration of migrations) {
    if (migration.version <= current) continue;
    db.transaction(() => {
      db.exec(migration.sql);
      db.pragma(`user_version = ${migration.version}`);
    })();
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

/** Opens an app's database and runs its pending migrations; `onMigration` hears of each one. */
export function openMigrated(file: string, migrations: Migration[], onMigration?: OnMigration): Db {
  const db = openSqlite(file);
  try {
    runMigrations(db, migrations, onMigration);
  } catch (error) {
    db.close();
    throw error;
  }
  return db;
}

/** The expected tables a database lacks. */
export function missingTables(db: Db, expected: string[]): string[] {
  const present = new Set(
    (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((row) => row.name),
  );
  return expected.filter((table) => !present.has(table));
}
