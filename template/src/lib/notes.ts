/** Notes, and the rules of their fields: the write page checks them before it sends a note, and the server always does. */
import { coreFieldError } from '@agt/core/lib/errors';
import type { FieldError } from '@agt/core/lib/errors';
import { errorsOf, lengthOf } from '@agt/core/lib/validation';

export interface NoteInput { title: string; body: string }

export interface NoteListItem {
  id: string;
  title: string;
  /** `id` is null once the member is deleted. */
  author: { id: string | null; name: string };
  createdAt: string;
  updatedAt: string;
}

export interface Note extends NoteListItem {
  /** Markdown. */
  body: string;
  /** Counts the changes. A change names the version it was made on, so nobody overwrites another's work unseen. */
  version: number;
}

export interface NotePage { items: NoteListItem[]; nextCursor: string | null }

export const NOTE_LIMITS = { title: 120, body: 20_000 } as const;

const textError = (field: keyof NoteInput, value: string, label: string) => {
  if (!value.trim()) return coreFieldError(field, 'required', label);
  return lengthOf(value) > NOTE_LIMITS[field] ? coreFieldError(field, 'too_long', label, { max: NOTE_LIMITS[field] }) : null;
};

export const noteErrors = ({ title, body }: NoteInput): FieldError[] =>
  errorsOf(textError('title', title.trim(), 'The title'), textError('body', body, 'The text'));
