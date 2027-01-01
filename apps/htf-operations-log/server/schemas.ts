/** The shapes of the app's requests and answers. An answer holds only the fields its schema names. */
import { Type } from '@sinclair/typebox';
import type { TInteger } from '@sinclair/typebox';
import { PublicAgtSignInSchema } from '@agt/agt-sign-in/server/status';
import { DraftRefSchema } from '@agt/core/server/drafts';
import { Nullable, NoticeSchema, Timestamp, Uuid, errorSchemas } from '@agt/core/server/schemas';
import { ADMIN_ERROR_CODES, ERROR_CODES, FIELD_CODES } from '../src/lib/errors';
import { LOG_ACTIONS, LOG_STATUSES } from '../src/lib/logRules';
import { MAX_NAME } from '../src/lib/logSearch';
import { LOG_EVENTS } from '../src/lib/logs';

export const { errorResponses } = errorSchemas({ errors: [...ERROR_CODES, ...ADMIN_ERROR_CODES], fields: FIELD_CODES });

/** What the app adds to the public settings. */
export const PUBLIC_SETTINGS = {
  iam: PublicAgtSignInSchema,
  historyAppUrl: Type.String(),
  htfUrl: Type.String(),
  maintainerName: Type.String({ description: 'Empty for no credit in the footer.' }),
  maintainerUrl: Type.String(),
};

const LogImageSchema = Type.Object({
  url: Type.String({ maxLength: 5000, description: 'An absolute address, or the path of an uploaded image.' }),
  caption: Type.String({ maxLength: 1000 }),
  credit: Type.String({ maxLength: 1000 }),
}, { additionalProperties: false });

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
  images: Type.Array(LogImageSchema),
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

// ------------------------------------------------------------------ writing and review

const oneOf = <Value extends string>(values: readonly Value[], description?: string) =>
  Type.Unsafe<Value>({ type: 'string', enum: [...values], ...(description ? { description } : {}) });
const text = (maxLength: number, description?: string) => Type.String({ maxLength, ...(description ? { description } : {}) });

/** What a member writes. `checkLog()` has the rules, as in the form. */
const CONTENT = {
  title: text(1000),
  body: text(10_000, 'Plain text; an empty line separates paragraphs.'),
  startDate: text(20, 'Date as YYYY-MM-DD.'),
  endDate: text(20, 'Date as YYYY-MM-DD, or empty.'),
  significance: text(50),
  eventType: text(50),
  galaxy: text(100),
  region: text(1000),
  system: text(1000),
  planet: text(1000),
  coordinates: text(50, 'Galactic coordinates XXXX:XXXX:XXXX:XXXX, or empty.'),
  planetIndex: Nullable(Type.Integer()),
  reportingTraveller: text(1000, 'Travellers cannot choose it: their logs have their own name.'),
  mentionedTravellers: text(5000, 'Names, separated by commas.'),
  mentionedCivilizations: text(5000, 'Names, separated by commas.'),
  links: Type.Array(text(5000), { maxItems: 10 }),
  images: Type.Array(LogImageSchema, { maxItems: 10 }),
};
const Version = Type.Integer({ minimum: 1, description: 'The log\'s version that the caller has; 409 conflict when it has changed since.' });
const ProposalVersion = Type.Integer({ minimum: 1, description: 'The version of the proposed change that the caller has; 409 conflict when it has changed since.' });
const NotifyDiscord = Type.Optional(Type.Boolean({ default: true, description: 'Announce the log on Discord, if announcements are on and it was never published before.' }));
const Note = Type.Optional(text(5000, 'For the author. Needed to request changes.'));
const strict = { additionalProperties: false };

export const LogCreateSchema = Type.Object(CONTENT, strict);
export const LogReplaceSchema = Type.Object({ version: Version, draft: Type.Optional(DraftRefSchema), ...CONTENT }, strict);
export const LogProposalSchema = Type.Object({ version: Version, proposalVersion: Nullable(ProposalVersion), draft: Type.Optional(DraftRefSchema), ...CONTENT }, strict);
/** What a member has written and not saved yet (`LogDraft` in `src/lib/logForm.ts`). */
export const DraftContentSchema = Type.Object({
  ...CONTENT, proposalVersion: Type.Integer({ minimum: 0, description: 'The version of the proposed change that the member began with; 0 for none.' }),
}, strict);
export const LogVersionSchema = Type.Object({ version: Version }, strict);
export const LogVersionQuery = Type.Object({ version: Version }, strict);
export const LogPublishSchema = Type.Object({ version: Version, notify: NotifyDiscord }, strict);
export const LogNoteSchema = Type.Object({ version: Version, note: Note }, strict);
export const ProposalVersionSchema = Type.Object({ proposalVersion: ProposalVersion }, strict);
export const ProposalNoteSchema = Type.Object({ proposalVersion: ProposalVersion, note: Note }, strict);

const ProposalStatusSchema = oneOf(['submitted', 'changes_requested']);
const ManagedLogItemSchema = Type.Object({
  id: Uuid,
  status: oneOf(LOG_STATUSES),
  version: Type.Integer(),
  authorId: Nullable(Uuid),
  authorName: Nullable(Type.String({ description: 'Null for an imported log, and once the member is deleted.' })),
  ...CONTENT,
  submittedAt: Nullable(Timestamp),
  publishedAt: Nullable(Timestamp),
  createdAt: Timestamp,
  updatedAt: Timestamp,
  proposalStatus: Nullable(ProposalStatusSchema),
});
export const ManagedLogSchema = Type.Object({
  ...ManagedLogItemSchema.properties,
  events: Type.Array(Type.Object({ id: Uuid, actorName: Type.String(), action: oneOf(LOG_EVENTS), note: Type.String(), createdAt: Timestamp }), { description: 'The history, the oldest first.' }),
  proposal: Nullable(Type.Object({
    status: ProposalStatusSchema, version: Type.Integer(), authorName: Type.String(), content: Type.Object(CONTENT), submittedAt: Timestamp,
  }, { description: 'The open change of a published log.' })),
  actions: Type.Array(oneOf(LOG_ACTIONS), { description: 'What the caller may do now.' }),
  canAnnounce: Type.Boolean({ description: 'Publishing it now can announce it on Discord.' }),
});
export const LogResultSchema = Type.Object({ log: ManagedLogSchema, notices: Type.Array(NoticeSchema) });
export const LogStepResultSchema = Type.Object({ ...LogResultSchema.properties, announced: Type.Boolean({ description: 'Its announcement waits to be sent to Discord.' }) });
export const ManagedLogPageSchema = Type.Object({ items: Type.Array(ManagedLogItemSchema), nextCursor: Nullable(Type.String()), total: Type.Integer() });
export const ManagedLogListQuery = Type.Object({
  ...LogListQuery.properties,
  status: filter('A status, or `any` for every log. Submitted logs and proposed changes come in the order they were submitted, everything else with the last change first.'),
  author: filter('`me` for the caller\'s own logs.'),
}, strict);
const STATUS_COUNTS = [...LOG_STATUSES, 'any'] as const;
export const AdminLogPageSchema = Type.Object({
  ...ManagedLogPageSchema.properties,
  counts: Type.Object(Object.fromEntries(STATUS_COUNTS.map((status) => [status, Type.Integer()])) as Record<(typeof STATUS_COUNTS)[number], TInteger>,
    { description: 'How many logs each status has, and all of them but the drafts.' }),
});
export const AdminLogListQuery = Type.Object({
  cursor: LogListQuery.properties.cursor,
  limit: LogListQuery.properties.limit,
  status: ManagedLogListQuery.properties.status,
}, strict);
export const LogCountsSchema = Type.Object({
  changesRequested: Type.Integer({ description: 'The caller\'s logs and proposed changes that were sent back to them.' }),
  review: Nullable(Type.Integer({ description: 'Logs and proposed changes that wait for review; null for Travellers.' })),
});
