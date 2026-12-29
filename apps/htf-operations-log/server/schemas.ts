/** The shapes of the app's requests and answers. An answer holds only the fields its schema names. */
import { Type } from '@sinclair/typebox';
import { PublicAgtSignInSchema } from '@agt/agt-sign-in/server/status';
import { Nullable, Timestamp, Uuid, errorSchemas } from '@agt/core/server/schemas';
import { ADMIN_ERROR_CODES, ERROR_CODES, FIELD_CODES } from '../src/lib/errors';

export const { errorResponses } = errorSchemas({ errors: [...ERROR_CODES, ...ADMIN_ERROR_CODES], fields: FIELD_CODES });

/** What the app adds to the public settings. */
export const PUBLIC_SETTINGS = {
  iam: PublicAgtSignInSchema,
  historyAppUrl: Type.String(),
  htfUrl: Type.String(),
  maintainerName: Type.String({ description: 'Empty for no credit in the footer.' }),
  maintainerUrl: Type.String(),
};

export const LogSchema = Type.Object({
  id: Uuid,
  title: Type.String(),
  body: Type.String({ description: 'Plain text; an empty line separates paragraphs.' }),
  startDate: Type.String({ description: 'Date as YYYY-MM-DD.' }),
  endDate: Type.String({ description: 'Date as YYYY-MM-DD, or empty.' }),
  significance: Type.String({ description: 'Major, Minor, Low, Event Detail or Insignificant.' }),
  eventType: Type.String(),
  galaxy: Type.String(),
  region: Type.String(),
  system: Type.String(),
  planet: Type.String(),
  coordinates: Type.String({ description: 'Galactic coordinates XXXX:XXXX:XXXX:XXXX, or empty.' }),
  planetIndex: Nullable(Type.Integer({ minimum: 0, maximum: 15, description: 'The first digit of the portal code; null when not given.' })),
  reportingTraveller: Type.String(),
  mentionedTravellers: Type.Array(Type.String()),
  mentionedCivilizations: Type.Array(Type.String()),
  links: Type.Array(Type.String()),
  images: Type.Array(Type.Object({
    url: Type.String({ description: 'An absolute address, or the path of an uploaded image.' }),
    caption: Type.String(),
    credit: Type.String(),
  })),
  publishedAt: Timestamp,
});

export const LogParams = Type.Object({ id: Type.String({ maxLength: 64 }) });
export const LogPageSchema = Type.Object({
  items: Type.Array(LogSchema),
  nextCursor: Nullable(Type.String()),
  total: Type.Integer({ description: 'How many there are on all pages.' }),
});
export const LogListQuery = Type.Object({
  cursor: Type.Optional(Type.String({ maxLength: 500 })),
  limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 200, description: 'Defaults to 24.' })),
}, { additionalProperties: false });
