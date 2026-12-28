/** A small app of its own, with notes and uploads, for the backup and restore tests. */
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { FastifyBaseLogger } from 'fastify';
import type { BackupDefinition, StoredUpload } from '../../server/backup';
import { BACKUP_SETTINGS, LOG_SETTINGS, resolveCoreConfig, siteSettings } from '../../server/config';
import type { CoreContext } from '../../server/context';
import { OperationLock } from '../../server/dataWrite';
import { LogStore } from '../../server/logs';
import { defineSettings } from '../../server/settings';
import { openMigrated } from '../../server/sqlite';

export const settings = defineSettings({ ...siteSettings('Example'), ...BACKUP_SETTINGS, ...LOG_SETTINGS });
const TIMES = 'created_at TEXT NOT NULL, updated_at TEXT NOT NULL';

export const NOTES: BackupDefinition = {
  title: 'AGT Example',
  migrations: [{
    version: 1, name: '0001_initial', sql: `
      CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, ${TIMES}) STRICT;
      CREATE TABLE admin (id INTEGER PRIMARY KEY CHECK (id = 1), username TEXT NOT NULL, password_hash TEXT NOT NULL, ${TIMES}) STRICT;
      CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, created_at TEXT NOT NULL, expires_at TEXT NOT NULL) STRICT;
      CREATE TABLE app_secrets (name TEXT PRIMARY KEY, value TEXT NOT NULL, ${TIMES}) STRICT;
      CREATE TABLE notes (text TEXT NOT NULL, upload_id TEXT REFERENCES uploads (id)) STRICT;
      CREATE TABLE uploads (id TEXT PRIMARY KEY, size INTEGER NOT NULL, sha256 TEXT NOT NULL) STRICT;`,
  }],
  tables: ['settings', 'admin', 'sessions', 'app_secrets', 'notes', 'uploads'],
  settings,
  contentCounts: (db) => ({ notes: (db.prepare('SELECT count(*) AS n FROM notes').get() as { n: number }).n }),
  uploads: {
    fileName: /^[0-9a-f-]{36}\.txt$/,
    stored: (db) => db.prepare("SELECT id, 'txt' AS extension, size AS sizeBytes, sha256 FROM uploads ORDER BY id").all() as StoredUpload[],
    remove: (db, ids) => {
      for (const id of ids) {
        db.prepare('UPDATE notes SET upload_id = NULL WHERE upload_id = ?').run(id);
        db.prepare('DELETE FROM uploads WHERE id = ?').run(id);
      }
    },
  },
};

export const notesConfig = (dir: string) =>
  resolveCoreConfig({}, null, path.join(dir, 'config.yaml'), { app: 'agt-example', port: 8099, envHost: undefined, baseDir: dir });

export function openNotes(dir: string): CoreContext {
  const config = notesConfig(dir);
  return {
    config, db: openMigrated(config.databaseFile, NOTES.migrations), logs: LogStore.open(config.logDatabaseFile),
    setupPassword: null, version: '1.2.3', operation: new OperationLock(),
  };
}

export function closeNotes(context: CoreContext): void {
  context.db.close();
  context.logs.close();
}

/** Adds a note, with an uploaded file of the same text. Returns the file's name. */
export function addNote(context: CoreContext, text: string): string {
  const id = randomUUID();
  mkdirSync(context.config.uploadsDir, { recursive: true });
  writeFileSync(path.join(context.config.uploadsDir, `${id}.txt`), text);
  context.db.prepare('INSERT INTO uploads (id, size, sha256) VALUES (?, ?, ?)')
    .run(id, Buffer.byteLength(text), createHash('sha256').update(text).digest('hex'));
  context.db.prepare('INSERT INTO notes (text, upload_id) VALUES (?, ?)').run(text, id);
  return `${id}.txt`;
}

export const notes = (context: CoreContext): string[] =>
  (context.db.prepare('SELECT text FROM notes ORDER BY rowid').all() as { text: string }[]).map(({ text }) => text);

/** A logger that keeps `<level>: <message>` lines. */
export function memoryLog(): { lines: string[]; log: FastifyBaseLogger } {
  const lines: string[] = [];
  const at = (level: string) => (_details: object, message: string) => { lines.push(`${level}: ${message}`); };
  return { lines, log: { info: at('info'), warn: at('warn'), error: at('error') } as unknown as FastifyBaseLogger };
}
