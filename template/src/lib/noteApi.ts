/** The calls of the notes' pages. */
import { apiRequest } from '@agt/core/lib/client';
import type { Note, NoteInput, NotePage } from './notes';

const memberNote = ({ id }: Pick<Note, 'id'>) => `/api/member/notes/${encodeURIComponent(id)}`;

export const listNotes = (cursor: string | null, signal?: AbortSignal) =>
  apiRequest<NotePage>(`/api/notes${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`, { signal });

export const getNote = (id: string, signal?: AbortSignal) => apiRequest<Note>(`/api/notes/${encodeURIComponent(id)}`, { signal });

/** Creates a note, or replaces the one it is given at that version. */
export const saveNote = (note: Note | null, input: NoteInput) => apiRequest<{ note: Note }>(note ? memberNote(note) : '/api/member/notes', {
  method: note ? 'PUT' : 'POST', json: note ? { ...input, version: note.version } : input,
}).then((body) => body.note);

export const deleteNote = (note: Note) => apiRequest<null>(`${memberNote(note)}?version=${note.version}`, { method: 'DELETE' });
