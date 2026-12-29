/** The shapes of the app's requests and answers. An answer holds only the fields its schema names. */
import { Type } from '@sinclair/typebox';
import { PublicAgtSignInSchema } from '@agt/agt-sign-in/server/status';
import { Nullable, Timestamp, Uuid, errorSchemas } from '@agt/core/server/schemas';
import { ADMIN_ERROR_CODES, ERROR_CODES, FIELD_CODES } from '../src/lib/errors';
import { MAX_NAME } from '../src/lib/logSearch';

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
/** Its value is checked by `checkFilters()`, as in the browser. */
const filter = (description: string) => Type.Optional(Type.String({ maxLength: 1000, description }));
export const LogListQuery = Type.Object({
  cursor: Type.Optional(Type.String({ maxLength: 500 })),
  limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 200, description: 'Defaults to 24.' })),
  q: filter('Words of the title, the text, the places and the names; the start of a word is enough, and every word has to match.'),
  eventType: filter('An event type.'),
  significance: filter('A significance level.'),
  galaxy: filter('A galaxy.'),
  region: filter('A region, whatever its case.'),
  system: filter('A system, whatever its case.'),
  traveller: filter('Who reported the log or is mentioned in it.'),
  civilization: filter('A mentioned civilization.'),
  from: filter('The first start date, YYYY-MM-DD.'),
  to: filter('The last start date, YYYY-MM-DD.'),
}, { additionalProperties: false });

export const NameParams = Type.Object({ name: Type.String({ minLength: 1, maxLength: MAX_NAME }) });
export const NameRecordSchema = Type.Object({
  name: Type.String({ description: 'As the logs spell it.' }),
  logs: Type.Integer({ description: 'How many logs have the name.' }),
  reported: Type.Integer({ description: 'Of those, how many they reported; 0 for a civilization.' }),
  mentioned: Type.Integer({ description: 'Of those, how many mention them.' }),
  firstDate: Type.String({ description: 'The first start date, YYYY-MM-DD.' }),
  lastDate: Type.String({ description: 'The last start date, YYYY-MM-DD.' }),
});

const Names = Type.Array(Type.String());
export const LogNamesSchema = Type.Object({ regions: Names, systems: Names, travellers: Names, civilizations: Names });

export const TimelineSchema = Type.Object({
  years: Type.Array(Type.Object({
    year: Type.Integer(),
    stardateYear: Type.Integer({ description: 'The year of its AGT stardates.' }),
    logs: Type.Array(Type.Pick(LogSchema, ['id', 'title', 'startDate', 'endDate', 'significance', 'eventType'])),
  })),
});

const Counts = Type.Array(Type.Object({ key: Type.String(), count: Type.Integer() }));
const TopCounts = Type.Object({ rows: Counts, distinct: Type.Integer({ description: 'How many different ones there are.' }) });
export const LogStatsSchema = Type.Object({
  total: Type.Integer(),
  years: Counts,
  significances: Counts,
  eventTypes: Counts,
  regions: TopCounts,
  travellers: TopCounts,
});
