/** The SQL of uploaded images and what uses them (UPL-1 to UPL-5, SRV-4). Every function that writes calls `assertDataWrite()`. */
import type { UploadExtension, UploadMimeType } from '../../lib/uploads';
import type { PagePosition } from '../cursor';
import { assertDataWrite } from '../dataWrite';
import type { Db } from '../sqlite';

const now = () => new Date().toISOString();

/** An upload row (UPL-1). */
export interface UploadRecord {
  id: string;
  /** A `member` without `uploadedBy` is a deleted one. */
  uploaderType: 'admin' | 'member' | 'anonymous';
  uploadedBy: string | null;
  mimeType: UploadMimeType;
  extension: UploadExtension;
  sizeBytes: number;
  sha256: string;
  width: number;
  height: number;
  /** Null while anything uses it. */
  unusedSince: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Content of the app that uses an upload, such as an article. The app chooses the types. */
export interface ImageTarget { targetType: string; targetId: string }

const COLUMNS = `u.id, u.uploader_type AS uploaderType, u.uploaded_by AS uploadedBy, u.mime_type AS mimeType, u.extension,
  u.size_bytes AS sizeBytes, u.sha256, u.width, u.height, u.unused_since AS unusedSince, u.created_at AS createdAt, u.updated_at AS updatedAt`;

/** Records a stored file (its file is written first, BAK-8). Unused until content uses it (UPL-1: its upload time). */
export function insertUpload(db: Db, upload: Omit<UploadRecord, 'unusedSince' | 'createdAt' | 'updatedAt'>): UploadRecord {
  assertDataWrite('insertUpload()');
  const timestamp = now();
  db.prepare(`INSERT INTO uploads (id, uploader_type, uploaded_by, mime_type, extension, size_bytes, sha256, width, height,
      unused_since, created_at, updated_at)
    VALUES (@id, @uploaderType, @uploadedBy, @mimeType, @extension, @sizeBytes, @sha256, @width, @height, @timestamp, @timestamp, @timestamp)`)
    .run({ ...upload, timestamp });
  return { ...upload, unusedSince: timestamp, createdAt: timestamp, updatedAt: timestamp };
}

export const getUpload = (db: Db, id: string): UploadRecord | null =>
  (db.prepare(`SELECT ${COLUMNS} FROM uploads u WHERE u.id = ?`).get(id) as UploadRecord | undefined) ?? null;

/** Whether the table of a database from before the core says what `UploadRecord` does. */
export const readsUploads = (db: Db): boolean => {
  const columns = db.prepare("SELECT name FROM pragma_table_info('uploads')").pluck().all() as string[];
  return columns.length === 0 || ['uploader_type', 'uploaded_by', 'size_bytes', 'unused_since'].every((name) => columns.includes(name));
};

/** Every upload (backups: each needs its file, BAK-3). */
export const storedUploads = (db: Db): UploadRecord[] => db.prepare(`SELECT ${COLUMNS} FROM uploads u ORDER BY u.id`).all() as UploadRecord[];

/** Of `ids`, those that exist and that `memberId` uploaded (SEC-9: the uploads a writer may add to content). */
export function uploadsOwnedBy(db: Db, ids: readonly string[], memberId: string): Set<string> {
  if (ids.length === 0) return new Set();
  const rows = db.prepare(`SELECT id FROM uploads WHERE id IN (SELECT value FROM json_each(?))
    AND uploader_type = 'member' AND uploaded_by = ?`).all(JSON.stringify(ids), memberId) as { id: string }[];
  return new Set(rows.map((row) => row.id));
}

/**
 * Records that `target` uses exactly these uploads (those that still exist), and marks every upload this touches as used
 * or unused since now (UPL-2). An app calls it in the transaction of every write of the content, with `[]` when the
 * content goes.
 */
export function recordImageUses(db: Db, { targetType, targetId }: ImageTarget, uploadIds: readonly string[]): void {
  assertDataWrite('recordImageUses()');
  const before = (db.prepare('SELECT upload_id FROM upload_uses WHERE target_type = ? AND target_id = ?').all(targetType, targetId) as { upload_id: string }[])
    .map((row) => row.upload_id);
  const ids = JSON.stringify(uploadIds);
  const timestamp = now();
  db.prepare('DELETE FROM upload_uses WHERE target_type = ? AND target_id = ? AND upload_id NOT IN (SELECT value FROM json_each(?))')
    .run(targetType, targetId, ids);
  db.prepare(`INSERT OR IGNORE INTO upload_uses (upload_id, target_type, target_id, created_at, updated_at)
    SELECT id, ?, ?, ?, ? FROM uploads WHERE id IN (SELECT value FROM json_each(?))`).run(targetType, targetId, timestamp, timestamp, ids);
  // Only rows whose state changes: one that was already unused keeps its time.
  db.prepare(`UPDATE uploads SET unused_since = CASE WHEN unused_since IS NULL THEN @timestamp END, updated_at = @timestamp
    WHERE id IN (SELECT value FROM json_each(@ids))
      AND (unused_since IS NULL) = NOT EXISTS (SELECT 1 FROM upload_uses x WHERE x.upload_id = uploads.id)`)
    .run({ ids: JSON.stringify([...new Set([...before, ...uploadIds])]), timestamp });
}

/** What uses an upload, in a fixed order. */
export const imageTargets = (db: Db, uploadId: string): ImageTarget[] =>
  db.prepare(`SELECT target_type AS targetType, target_id AS targetId FROM upload_uses WHERE upload_id = ?
    ORDER BY target_type, target_id`).all(uploadId) as ImageTarget[];

/** An upload as a list shows it (UPL-4, UPL-5). */
export interface UploadListItem extends UploadRecord { uploaderUsername: string | null }

/** Uploads newest first (UPL-4, UPL-5): every one, or one member's (`uploader`); only the unused ones with `unused`. */
export function listUploads(db: Db, options: { uploader?: string; unused?: boolean; limit: number; after: PagePosition | null }):
  { items: UploadListItem[]; next: PagePosition | null } {
  const rows = db.prepare(`SELECT ${COLUMNS}, m.username AS uploaderUsername
    FROM uploads u LEFT JOIN members m ON m.id = u.uploaded_by
    WHERE (@uploader IS NULL OR (u.uploader_type = 'member' AND u.uploaded_by = @uploader))
      AND (@unused = 0 OR u.unused_since IS NOT NULL)
      AND (@afterAt IS NULL OR u.created_at < @afterAt OR (u.created_at = @afterAt AND u.id < @afterId))
    ORDER BY u.created_at DESC, u.id DESC LIMIT @take`).all({
    uploader: options.uploader ?? null, unused: options.unused ? 1 : 0, afterAt: options.after?.createdAt ?? null,
    afterId: options.after?.id ?? null, take: options.limit + 1,
  }) as UploadListItem[];
  const items = rows.slice(0, options.limit);
  const last = items.at(-1);
  return { items, next: rows.length > options.limit && last ? { createdAt: last.createdAt, id: last.id } : null };
}

/** The Images tab's summary (UPL-4). */
export function uploadSummary(db: Db): { count: number; totalBytes: number; unusedCount: number; unusedBytes: number } {
  return db.prepare(`SELECT count(*) AS count, coalesce(sum(size_bytes), 0) AS totalBytes,
      count(unused_since) AS unusedCount, coalesce(sum(CASE WHEN unused_since IS NOT NULL THEN size_bytes END), 0) AS unusedBytes
    FROM uploads`).get() as { count: number; totalBytes: number; unusedCount: number; unusedBytes: number };
}

/** Deletes the rows of these uploads with their uses, whatever uses them. The app has unlinked them before. */
export function deleteUploadRows(db: Db, ids: readonly string[]): void {
  assertDataWrite('deleteUploadRows()');
  const list = JSON.stringify(ids);
  // Not left to the foreign key: a backup's snapshot is open without them.
  db.prepare('DELETE FROM upload_uses WHERE upload_id IN (SELECT value FROM json_each(?))').run(list);
  db.prepare('DELETE FROM uploads WHERE id IN (SELECT value FROM json_each(?))').run(list);
}

/**
 * Deletes every upload unused since before `before` (UPL-3), or every unused one with `before` null (UPL-4's
 * clean-up). The condition is in the `DELETE` itself (UPL-2); the caller removes exactly the files it returns.
 */
export function deleteUnusedUploads(db: Db, before: string | null): Pick<UploadRecord, 'id' | 'extension' | 'sizeBytes'>[] {
  assertDataWrite('deleteUnusedUploads()');
  return db.prepare(`DELETE FROM uploads WHERE unused_since IS NOT NULL AND (? IS NULL OR unused_since < ?)
      AND NOT EXISTS (SELECT 1 FROM upload_uses x WHERE x.upload_id = uploads.id)
    RETURNING id, extension, size_bytes AS sizeBytes`).all(before, before) as Pick<UploadRecord, 'id' | 'extension' | 'sizeBytes'>[];
}
