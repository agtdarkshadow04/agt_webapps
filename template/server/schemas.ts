/** The shapes of the app's requests and answers. An answer holds only the fields its schema names. */
import { Type } from '@sinclair/typebox';
import { PublicAgtSignInSchema } from '@agt/agt-sign-in/server/status';
import { NoticeSchema, Nullable, Timestamp, Uuid, errorSchemas } from '@agt/core/server/schemas';
import { ADMIN_ERROR_CODES, ERROR_CODES, FIELD_CODES } from '../src/lib/errors';

export const { errorResponses } = errorSchemas({ errors: [...ERROR_CODES, ...ADMIN_ERROR_CODES], fields: FIELD_CODES });

/** What the app adds to the public settings. */
export const PUBLIC_SETTINGS = { iam: PublicAgtSignInSchema };

const Version = Type.Integer({ minimum: 1, description: 'The version the note was read at; `409 note_changed` once it has another.' });

export const NoteListItemSchema = Type.Object({
  id: Uuid,
  title: Type.String(),
  author: Type.Object({ id: Nullable(Uuid), name: Type.String({ description: 'Kept as text once the member is deleted.' }) }),
  createdAt: Timestamp,
  updatedAt: Timestamp,
});

export const NoteSchema = Type.Object({
  ...NoteListItemSchema.properties,
  body: Type.String({ description: 'Markdown, rendered without raw HTML.' }),
  version: Type.Integer(),
});

export const NotePageSchema = Type.Object({ items: Type.Array(NoteListItemSchema), nextCursor: Nullable(Type.String()) });
export const NoteListQuery = Type.Object({
  cursor: Type.Optional(Type.String({ maxLength: 500 })),
  limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 100, description: 'Defaults to 25.' })),
}, { additionalProperties: false });

export const NoteParams = Type.Object({ id: Type.String({ maxLength: 64 }) });
export const NoteVersionQuery = Type.Object({ version: Version }, { additionalProperties: false });
/** The rules of the fields are in `src/lib/notes.ts`, which the write page checks too. */
const input = { title: Type.String(), body: Type.String() };
export const NoteCreateSchema = Type.Object(input, { additionalProperties: false });
export const NoteReplaceSchema = Type.Object({ ...input, version: Version }, { additionalProperties: false });
export const SavedNoteSchema = Type.Object({ note: NoteSchema, notices: Type.Array(NoticeSchema) });
