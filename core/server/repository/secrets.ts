/** The SQL of `app_secrets`: values the app creates for itself and keeps in its database (SEC-8, SRV-4). */
import { assertDataWrite } from '../dataWrite';
import type { Db } from '../sqlite';

export function getSecret(db: Db, name: string): string | null {
  return (db.prepare('SELECT value FROM app_secrets WHERE name = ?').get(name) as { value: string } | undefined)?.value ?? null;
}

/** Stores a value, replacing the one with this name. */
export function setSecret(db: Db, name: string, value: string): void {
  assertDataWrite('setSecret()');
  const now = new Date().toISOString();
  db.prepare(`INSERT INTO app_secrets (name, value, created_at, updated_at) VALUES (?, ?, ?, ?)
    ON CONFLICT (name) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`).run(name, value, now, now);
}
