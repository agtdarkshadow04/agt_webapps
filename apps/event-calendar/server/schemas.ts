/** The shapes of the app's requests and answers. An answer holds only the fields its schema names. */
import { Type } from '@sinclair/typebox';
import { PublicAgtSignInSchema } from '@agt/agt-sign-in/server/status';
import { Nullable, Timestamp, Uuid, errorSchemas } from '@agt/core/server/schemas';
import { ADMIN_ERROR_CODES, ERROR_CODES, FIELD_CODES } from '../src/lib/errors';

export const { errorResponses } = errorSchemas({ errors: [...ERROR_CODES, ...ADMIN_ERROR_CODES], fields: FIELD_CODES });

/** What the app adds to the public settings. */
export const PUBLIC_SETTINGS = {
  iam: PublicAgtSignInSchema,
  glyphToolUrl: Type.String({ description: 'The glyph tool that an event\'s portal address opens in.' }),
};

export const EventSummarySchema = Type.Object({
  id: Uuid,
  legacyId: Nullable(Type.String({ description: 'The four hexadecimal digits that links from before version 1 have.' })),
  name: Type.String(),
  type: Type.String(),
  civilization: Nullable(Type.String({ description: 'Who hosts it.' })),
  start: Timestamp,
  end: Nullable(Timestamp),
  galaxy: Type.String(),
  region: Type.String(),
  system: Type.String(),
  planet: Nullable(Type.String()),
  portalCode: Type.String({ description: 'Usually the 12 hexadecimal digits of a portal address.' }),
});

export const EventSchema = Type.Object({
  ...EventSummarySchema.properties,
  description: Type.String({ description: 'Markdown, rendered without raw HTML.' }),
  links: Type.Array(Type.String()),
  coverUrl: Nullable(Type.String({ description: 'Its cover image, on this site.' })),
});

export const EventListSchema = Type.Object({
  items: Type.Array(EventSummarySchema),
  nextCursor: Type.Null({ description: 'There is always one page.' }),
});
export const HolidayListSchema = Type.Object({
  items: Type.Array(Type.Object({
    id: Uuid,
    name: Type.String(),
    civilization: Type.String(),
    date: Type.String({ description: 'The first one, as YYYY-MM-DD. It returns every year.' }),
    type: Type.String(),
  })),
  nextCursor: Type.Null({ description: 'There is always one page.' }),
});

export const ChangeListSchema = Type.Object({
  items: Type.Array(Type.Object({
    id: Uuid,
    date: Type.String({ description: 'YYYY-MM-DD.' }),
    changes: Type.Array(Type.String()),
  })),
  nextCursor: Type.Null({ description: 'There is always one page.' }),
});

export const EventParams = Type.Object({ id: Type.String({ maxLength: 64 }) });
