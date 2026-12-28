/** Reading and writing notes. Who may use a route, its audit entry and its place in a data write follow from its entry. */
import { setAudit } from '@agt/core/server/audit';
import { decodeCursor, encodeCursor } from '@agt/core/server/cursor';
import { HttpError } from '@agt/core/server/http';
import { uploadIdsInMarkdown } from '@agt/core/server/markdownUploads';
import { uploadsOwnedBy } from '@agt/core/server/repository/uploads';
import { route } from '@agt/core/server/route';
import type { RouteDefinition } from '@agt/core/server/route';
import { NoContent } from '@agt/core/server/schemas';
import type { AdminMember } from '@agt/core/lib/members';
import { coreFieldError } from '@agt/core/lib/errors';
import { isUuidV4 } from '@agt/core/lib/validation';
import { roleAtLeast } from '../src/lib/api';
import { noteErrors } from '../src/lib/notes';
import type { Note, NoteInput } from '../src/lib/notes';
import type { AppContext } from './context';
import * as repo from './repository';
import {
  NoteCreateSchema, NoteListQuery, NotePageSchema, NoteParams, NoteReplaceSchema, NoteSchema, NoteVersionQuery, SavedNoteSchema,
} from './schemas';

const PAGE_SIZE = 25;

export function noteRoutes(context: AppContext): RouteDefinition[] {
  // Always `context.db`, never a copy of it: a restore puts another database there.
  const found = (id: string): Note => {
    const note = isUuidV4(id) ? repo.getNote(context.db, id) : null;
    if (!note) throw new HttpError(404, 'not_found', 'Note not found.');
    return note;
  };
  const changed = () => new HttpError(409, 'note_changed', 'Somebody else changed this note meanwhile.');

  /** Hiding a button is not access control: the server checks the role of every write. */
  function editor(member: AdminMember | null | undefined): AdminMember {
    if (!member || !roleAtLeast(member.role, 'Editor')) throw new HttpError(403, 'forbidden', 'Only Editors write notes.');
    return member;
  }

  /** The note as it is stored, or what is wrong with it. A writer adds only images they uploaded: others may not be public. */
  function checked(raw: NoteInput, member: AdminMember, before: Note | null): NoteInput {
    const input = { title: raw.title.trim(), body: raw.body };
    const errors = noteErrors(input);
    const known = new Set(before ? uploadIdsInMarkdown(before.body) : []);
    const added = uploadIdsInMarkdown(input.body).filter((id) => !known.has(id));
    const owned = uploadsOwnedBy(context.db, added, member.id);
    if (added.some((id) => !owned.has(id))) errors.push(coreFieldError('body', 'not_allowed', 'The text'));
    if (errors.length > 0) throw new HttpError(400, 'validation_failed', errors[0].message, errors);
    return input;
  }

  return [
    route({
      method: 'GET', url: '/api/notes', auth: 'none', writesData: false,
      operationId: 'listNotes', tag: 'notes', summary: 'Lists the notes, newest first.',
      schema: { querystring: NoteListQuery, response: { 200: NotePageSchema } },
      handler: async ({ query }) => {
        const { items, next } = repo.listNotes(context.db, { limit: query.limit ?? PAGE_SIZE, after: decodeCursor(query.cursor) });
        return { items, nextCursor: next && encodeCursor(next) };
      },
    }),

    route({
      method: 'GET', url: '/api/notes/:id', auth: 'none', writesData: false,
      operationId: 'getNote', tag: 'notes', summary: 'Returns a note with its text.',
      schema: { params: NoteParams, response: { 200: NoteSchema } },
      handler: async ({ params }) => found(params.id),
    }),

    route({
      method: 'POST', url: '/api/member/notes', auth: 'member', writesData: true,
      operationId: 'createNote', tag: 'notes', summary: 'Creates a note (Editors).',
      schema: { body: NoteCreateSchema, response: { 201: SavedNoteSchema } },
      handler: async (request, reply) => {
        const member = editor(request.member);
        const note = repo.insertNote(context.db, checked(request.body, member, null), member);
        setAudit(request, { targetType: repo.NOTE, targetId: note.id, details: { title: note.title } });
        return reply.code(201).send({ note, notices: [] });
      },
    }),

    route({
      method: 'PUT', url: '/api/member/notes/:id', auth: 'member', writesData: true,
      operationId: 'replaceNote', tag: 'notes', summary: 'Replaces a note\'s title and text at the version it was read at (Editors).',
      schema: { params: NoteParams, body: NoteReplaceSchema, response: { 200: SavedNoteSchema } },
      handler: async (request) => {
        const member = editor(request.member);
        const before = found(request.params.id);
        setAudit(request, { targetType: repo.NOTE, targetId: before.id, details: { title: before.title } });
        const input = checked(request.body, member, before);
        const note = repo.updateNote(context.db, before.id, request.body.version, input);
        if (!note) throw changed();
        // Names of changed fields, never what was written.
        const fields = (['title', 'body'] as const).filter((field) => before[field] !== note[field]);
        setAudit(request, { targetType: repo.NOTE, targetId: note.id, details: { title: note.title, fields } });
        return { note, notices: [] };
      },
    }),

    route({
      method: 'DELETE', url: '/api/member/notes/:id', auth: 'member', writesData: true,
      operationId: 'deleteNote', tag: 'notes', summary: 'Deletes a note at the version it was read at (Editors).',
      schema: { params: NoteParams, querystring: NoteVersionQuery, response: { 204: NoContent } },
      handler: async (request, reply) => {
        editor(request.member);
        const note = found(request.params.id);
        setAudit(request, { targetType: repo.NOTE, targetId: note.id, details: { title: note.title } });
        if (!repo.deleteNote(context.db, note.id, request.query.version)) throw changed();
        return reply.code(204).send(null);
      },
    }),
  ];
}
