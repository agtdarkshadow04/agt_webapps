/** The SQL of drafts. Every function that writes calls `assertDataWrite()`, and keeps the images that a draft shows. */
import { randomUUID } from 'node:crypto';
import type { Draft, DraftContent, DraftItem, DraftRef, DraftTarget } from '../../lib/drafts';
import { assertDataWrite } from '../dataWrite';
import type { Db } from '../sqlite';
import { recordImageUses, uploadsOwnedBy } from './uploads';

/** The `targetType` of an image that a draft shows. */
export const DRAFT = 'draft';

type Row = { id: string; version: number; title: string; updatedAt: string; targetId: string | null; targetVersion: number | null };
const COLUMNS = 'id, version, title, updated_at AS updatedAt, target_id AS targetId, target_version AS targetVersion';
const itemOf = ({ targetId, targetVersion, ...row }: Row): DraftItem =>
  ({ ...row, target: targetId === null ? null : { id: targetId, version: targetVersion! } });

/** A member's drafts, the latest first, or only the one that changes `targetId`. */
export const listDrafts = (db: Db, memberId: string, targetId: string | null = null): DraftItem[] =>
  (db.prepare(`SELECT ${COLUMNS} FROM drafts WHERE member_id = @memberId AND (@targetId IS NULL OR target_id = @targetId)
    ORDER BY updated_at DESC, id DESC`).all({ memberId, targetId }) as Row[]).map(itemOf);

/** A draft of this member. Nobody else's is ever found. */
export function getDraft(db: Db, id: string, memberId: string): Draft | null {
  const row = db.prepare(`SELECT ${COLUMNS}, content FROM drafts WHERE id = ? AND member_id = ?`).get(id, memberId) as (Row & { content: string }) | undefined;
  return row ? { ...itemOf(row), content: JSON.parse(row.content) as DraftContent } : null;
}

/** What the lists of images need to know about a draft. */
export const draftUse = (db: Db, id: string): { memberId: string; title: string; targetId: string | null } | null =>
  (db.prepare('SELECT member_id AS memberId, title, target_id AS targetId FROM drafts WHERE id = ?').get(id) as
    { memberId: string; title: string; targetId: string | null } | undefined) ?? null;

export interface DraftInput { content: DraftContent; target: DraftTarget | null; /** The uploads it shows. */ images: string[] }

/** Only the member's own uploads: a draft that names another image must not keep it from being deleted. */
const keepImages = (db: Db, id: string, memberId: string, images: string[]) =>
  recordImageUses(db, { targetType: DRAFT, targetId: id }, [...uploadsOwnedBy(db, images, memberId)]);

/** Null if the member has a draft for this content already. */
export function insertDraft(db: Db, memberId: string, { content, target, images }: DraftInput): DraftItem | null {
  assertDataWrite('insertDraft()');
  const id = randomUUID();
  const now = new Date().toISOString();
  const { changes } = db.prepare(`INSERT INTO drafts (id, member_id, target_id, target_version, title, content, created_at, updated_at)
    VALUES (@id, @memberId, @targetId, @targetVersion, @title, @content, @now, @now) ON CONFLICT (member_id, target_id) DO NOTHING`)
    .run({ id, memberId, targetId: target?.id ?? null, targetVersion: target?.version ?? null, title: content.title, content: JSON.stringify(content), now });
  if (changes === 0) return null;
  keepImages(db, id, memberId, images);
  return { id, version: 1, target, title: content.title, updatedAt: now };
}

/** Null if the draft is no longer at this version. What it changes stays the same; only the version of that may be a later one. */
export function updateDraft(db: Db, draft: DraftItem, version: number, memberId: string, { content, target, images }: DraftInput): DraftItem | null {
  assertDataWrite('updateDraft()');
  const now = new Date().toISOString();
  const { changes } = db.prepare(`UPDATE drafts SET target_version = @targetVersion, title = @title, content = @content, updated_at = @now, version = version + 1
    WHERE id = @id AND member_id = @memberId AND version = @version`)
    .run({ id: draft.id, memberId, version, targetVersion: target?.version ?? null, title: content.title, content: JSON.stringify(content), now });
  if (changes === 0) return null;
  keepImages(db, draft.id, memberId, images);
  return { id: draft.id, version: version + 1, target, title: content.title, updatedAt: now };
}

function remove(db: Db, ids: string[]): number {
  for (const id of ids) {
    db.prepare('DELETE FROM drafts WHERE id = ?').run(id);
    recordImageUses(db, { targetType: DRAFT, targetId: id }, []);
  }
  return ids.length;
}

export function deleteDraft(db: Db, id: string, memberId: string): boolean {
  assertDataWrite('deleteDraft()');
  return remove(db, db.prepare('SELECT id FROM drafts WHERE id = ? AND member_id = ?').pluck().all(id, memberId) as string[]) > 0;
}

/**
 * For the write that puts a draft into the app's content: the draft has done its work. One that another window has saved since
 * stays, because this write does not have what was written there.
 */
export function finishDraft(db: Db, { id, version }: DraftRef, memberId: string): void {
  assertDataWrite('finishDraft()');
  remove(db, db.prepare('SELECT id FROM drafts WHERE id = ? AND member_id = ? AND version = ?').pluck().all(id, memberId, version) as string[]);
}

/** When the content they change is deleted. */
export function deleteDraftsOf(db: Db, targetId: string): void {
  assertDataWrite('deleteDraftsOf()');
  remove(db, db.prepare('SELECT id FROM drafts WHERE target_id = ?').pluck().all(targetId) as string[]);
}

/** When their writer is deleted. Not left to the foreign key, which knows nothing of their images. */
export function deleteDraftsBy(db: Db, memberId: string): void {
  assertDataWrite('deleteDraftsBy()');
  remove(db, db.prepare('SELECT id FROM drafts WHERE member_id = ?').pluck().all(memberId) as string[]);
}

/** Runs the app's own write, which ends the draft that it comes from, if there is one, in the same transaction. */
export const savingDraft = <Result>(db: Db, memberId: string, draft: DraftRef | undefined, save: () => Result): Result => db.transaction(() => {
  const saved = save();
  if (draft) finishDraft(db, draft, memberId);
  return saved;
})();
