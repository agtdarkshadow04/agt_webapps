/** All SQL of the app's own tables. */
import { randomUUID } from 'node:crypto';
import type { PagePosition } from '@agt/core/server/cursor';
import { assertDataWrite } from '@agt/core/server/dataWrite';
import { uploadIdsInMarkdown } from '@agt/core/server/markdownUploads';
import { recordImageUses } from '@agt/core/server/repository/uploads';
import type { Db } from '@agt/core/server/sqlite';
import type { Note, NoteInput, NoteListItem } from '../src/lib/notes';

/** What an image belongs to when a note shows it. */
export const NOTE = 'note';

type NoteRow = Omit<Note, 'author'> & { authorId: string | null; authorName: string };

const LIST_COLUMNS = `id, title, author_id AS authorId, author_name AS authorName, created_at AS createdAt, updated_at AS updatedAt`;

const withAuthor = <Row extends { authorId: string | null; authorName: string }>({ authorId, authorName, ...note }: Row) =>
  ({ ...note, author: { id: authorId, name: authorName } });

export function getNote(db: Db, id: string): Note | null {
  const row = db.prepare(`SELECT ${LIST_COLUMNS}, body, version FROM notes WHERE id = ?`).get(id) as NoteRow | undefined;
  return row ? withAuthor(row) : null;
}

/** A page of notes, newest first, after `after`. */
export function listNotes(db: Db, { limit, after }: { limit: number; after: PagePosition | null }): { items: NoteListItem[]; next: PagePosition | null } {
  const rows = db.prepare(`SELECT ${LIST_COLUMNS} FROM notes
    WHERE @afterAt IS NULL OR created_at < @afterAt OR (created_at = @afterAt AND id < @afterId)
    ORDER BY created_at DESC, id DESC LIMIT @take`)
    .all({ afterAt: after?.createdAt ?? null, afterId: after?.id ?? null, take: limit + 1 }) as Omit<NoteRow, 'body' | 'version'>[];
  const items = rows.slice(0, limit).map(withAuthor);
  const last = items.at(-1);
  return { items, next: rows.length > limit && last ? { createdAt: last.createdAt, id: last.id } : null };
}

/** The images a note shows are recorded with every write of it: the core deletes unused ones, and shows who may see them. */
const recordImages = (db: Db, id: string, body: string) => recordImageUses(db, { targetType: NOTE, targetId: id }, uploadIdsInMarkdown(body));

export function insertNote(db: Db, { title, body }: NoteInput, author: { id: string; displayName: string }): Note {
  assertDataWrite('insertNote');
  const id = randomUUID();
  const now = new Date().toISOString();
  db.prepare(`INSERT INTO notes (id, title, body, author_id, author_name, created_at, updated_at)
    VALUES (@id, @title, @body, @authorId, @authorName, @now, @now)`)
    .run({ id, title, body, authorId: author.id, authorName: author.displayName, now });
  recordImages(db, id, body);
  return getNote(db, id)!;
}

/** Null if the note is no longer at this version: somebody else changed it. */
export function updateNote(db: Db, id: string, version: number, { title, body }: NoteInput): Note | null {
  assertDataWrite('updateNote');
  const { changes } = db.prepare(`UPDATE notes SET title = @title, body = @body, version = version + 1, updated_at = @now
    WHERE id = @id AND version = @version`).run({ id, version, title, body, now: new Date().toISOString() });
  if (changes === 0) return null;
  recordImages(db, id, body);
  return getNote(db, id);
}

/** False if the note is no longer at this version. */
export function deleteNote(db: Db, id: string, version: number): boolean {
  assertDataWrite('deleteNote');
  if (db.prepare('DELETE FROM notes WHERE id = ? AND version = ?').run(id, version).changes === 0) return false;
  recordImageUses(db, { targetType: NOTE, targetId: id }, []);
  return true;
}

/** For the report before a restore. */
export function contentCounts(db: Db): Record<string, number> {
  const count = (table: string) => (db.prepare(`SELECT count(*) AS count FROM ${table}`).get() as { count: number }).count;
  return { members: count('members'), notes: count('notes') };
}
