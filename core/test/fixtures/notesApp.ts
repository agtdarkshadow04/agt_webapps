/** A small app of its own, with notes and uploads, for the backup and restore tests. */
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { FastifyBaseLogger } from 'fastify';
import type { BackupDefinition } from '../../server/backup';
import { BACKUP_SETTINGS, IMAGE_SETTINGS, LOG_SETTINGS, SESSION_SETTINGS, resolveCoreConfig, siteSettings } from '../../server/config';
import type { CoreContext } from '../../server/context';
import { OperationLock, asOperationOwner } from '../../server/dataWrite';
import { LogStore } from '../../server/logs';
import { insertUpload } from '../../server/repository/uploads';
import { defineSettings } from '../../server/settings';
import { openMigrated } from '../../server/schema';

export const settings = defineSettings({ ...siteSettings('Example'), ...BACKUP_SETTINGS, ...SESSION_SETTINGS, ...IMAGE_SETTINGS, ...LOG_SETTINGS });

export const NOTES: BackupDefinition = {
  title: 'AGT Example',
  schema: {
    migrations: [{
      version: 1, name: '0001_initial', sql: 'CREATE TABLE notes (text TEXT NOT NULL, upload_id TEXT REFERENCES uploads (id)) STRICT;',
    }],
    tables: ['notes'],
  },
  settings,
  contentCounts: (db) => ({ notes: (db.prepare('SELECT count(*) AS n FROM notes').get() as { n: number }).n }),
  images: {
    unlink: (db, ids) => {
      for (const id of ids) db.prepare('UPDATE notes SET upload_id = NULL WHERE upload_id = ?').run(id);
    },
  },
};

export const notesConfig = (dir: string) =>
  resolveCoreConfig({}, null, path.join(dir, 'config.yaml'), { app: 'agt-example', port: 8099, envHost: undefined, baseDir: dir });

export function openNotes(dir: string): CoreContext {
  const config = notesConfig(dir);
  return {
    config, db: openMigrated(config.databaseFile, NOTES.schema), logs: LogStore.open(config.logDatabaseFile),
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
  writeFileSync(path.join(context.config.uploadsDir, `${id}.png`), text);
  asOperationOwner(() => insertUpload(context.db, {
    id, uploaderType: 'admin', uploadedBy: null, mimeType: 'image/png', extension: 'png', sizeBytes: Buffer.byteLength(text),
    sha256: createHash('sha256').update(text).digest('hex'), width: 1, height: 1,
  }));
  context.db.prepare('INSERT INTO notes (text, upload_id) VALUES (?, ?)').run(text, id);
  return `${id}.png`;
}

export const notes = (context: CoreContext): string[] =>
  (context.db.prepare('SELECT text FROM notes ORDER BY rowid').all() as { text: string }[]).map(({ text }) => text);

/** A logger that keeps `<level>: <message>` lines. */
export function memoryLog(): { lines: string[]; log: FastifyBaseLogger } {
  const lines: string[] = [];
  const at = (level: string) => (_details: object, message: string) => { lines.push(`${level}: ${message}`); };
  return { lines, log: { info: at('info'), warn: at('warn'), error: at('error') } as unknown as FastifyBaseLogger };
}
