/** The shapes of the app's requests and answers. An answer holds only the fields its schema names. */
import { Type } from '@sinclair/typebox';
import { PublicAgtSignInSchema } from '@agt/agt-sign-in/server/status';
import { Nullable, Timestamp, Uuid, errorSchemas } from '@agt/core/server/schemas';
import { ADMIN_ERROR_CODES, ERROR_CODES, FIELD_CODES } from '../src/lib/errors';

export const { errorResponses, FieldErrorSchema } = errorSchemas({ errors: [...ERROR_CODES, ...ADMIN_ERROR_CODES], fields: FIELD_CODES });

/** What the app adds to the public settings. */
export const PUBLIC_SETTINGS = {
  iam: PublicAgtSignInSchema,
  glyphToolUrl: Type.String({ description: 'The glyph tool that an event\'s portal address opens in.' }),
  submissionsOpen: Type.Boolean({ description: 'Whether anyone can submit an event at the moment.' }),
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

const closed = { additionalProperties: false } as const;
/** The server measures and checks each text itself, and says what is wrong with it. */
const text = (description?: string) => Type.String(description ? { description } : {});

export const EventContentSchema = Type.Object({
  name: text(), type: text(), civilization: Nullable(text('Who hosts it.')),
  start: text('UTC, such as 2031-09-10T10:00:00Z.'), end: Nullable(text('UTC, not before the start.')),
  description: text('Markdown.'), links: Type.Array(text(), { maxItems: 100 }),
  galaxy: text(), region: text(), system: text(), planet: Nullable(text()), portalCode: text('12 digits and letters.'),
  coverImageId: Nullable(text('One of the caller\'s own uploads, or the cover that the event has.')),
}, closed);

const Version = Type.Integer({ minimum: 1, description: 'The version that the caller has seen. `409 conflict` if there is a newer one.' });
export const EventReplaceSchema = Type.Object({ ...EventContentSchema.properties, version: Version }, closed);
export const EventVersionSchema = Type.Object({ version: Version }, closed);
export const EventVersionQuery = EventVersionSchema;

export const EventListQuery = Type.Object({
  cursor: Type.Optional(Type.String({ maxLength: 512 })),
  limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 100, description: 'Defaults to 24.' })),
}, closed);

const EventStatusSchema = Type.Union([Type.Literal('pending'), Type.Literal('published'), Type.Literal('unpublished'), Type.Literal('rejected')]);

const Published = Type.Boolean({ description: 'Whether everyone sees it.' });
const editable = { published: Published, version: Type.Integer() };
export const HolidayInputSchema = Type.Object({
  name: text(), civilization: text('Whose holiday it is.'), date: text('The first one, as YYYY-MM-DD. It returns every year.'), type: text(), published: Published,
}, closed);
export const HolidayReplaceSchema = Type.Object({ ...HolidayInputSchema.properties, version: Version }, closed);
const AdminHolidaySchema = Type.Object({ ...HolidayListSchema.properties.items.items.properties, ...editable });
export const AdminHolidayListSchema = Type.Object({ items: Type.Array(AdminHolidaySchema), nextCursor: HolidayListSchema.properties.nextCursor });
export const ChangeInputSchema = Type.Object({
  date: text('YYYY-MM-DD.'), changes: text('What changed. A comma or a new line starts the next change.'), published: Published,
}, closed);
export const ChangeReplaceSchema = Type.Object({ ...ChangeInputSchema.properties, version: Version }, closed);
const AdminChangeSchema = Type.Object({ id: Uuid, ...ChangeInputSchema.properties, ...editable });
export const AdminChangeListSchema = Type.Object({ items: Type.Array(AdminChangeSchema), nextCursor: ChangeListSchema.properties.nextCursor });
const NoNotices = Type.Array(FieldErrorSchema, { description: 'Always empty so far.' });
export const AdminHolidayResultSchema = Type.Object({ holiday: AdminHolidaySchema, notices: NoNotices });
export const AdminChangeResultSchema = Type.Object({ entry: AdminChangeSchema, notices: NoNotices });

const ManagedEventSummarySchema = Type.Object({
  ...EventSummarySchema.properties,
  status: EventStatusSchema,
  coverUrl: EventSchema.properties.coverUrl,
  submittedBy: Nullable(Type.String({ description: 'The member\'s display name; null for an event of a visitor, the Admin or a deleted member, and for whoever may not know it.' })),
  submittedAt: Timestamp,
});
export const ManagedEventPageSchema = Type.Object({ items: Type.Array(ManagedEventSummarySchema), nextCursor: Nullable(Type.String()) });

export const ManagedEventSchema = Type.Object({
  ...ManagedEventSummarySchema.properties,
  description: EventSchema.properties.description,
  links: EventSchema.properties.links,
  coverImageId: Nullable(Uuid),
  version: Type.Integer(),
  actions: Type.Array(Type.Union([
    Type.Literal('edit'), Type.Literal('withdraw'), Type.Literal('publish'), Type.Literal('reject'), Type.Literal('unpublish'), Type.Literal('delete'),
  ]), { description: 'What the caller may do with it.' }),
});
export const EventResultSchema = Type.Object({ event: ManagedEventSchema, notices: NoNotices });
export const EventCountsSchema = Type.Object({ pending: Type.Integer() });

const AgtUsername = Nullable(Type.String({ description: 'The AGT username that a visitor gave with it. Nobody has checked it.' }));
export const AdminEventListQuery = Type.Object({
  ...EventListQuery.properties,
  status: Type.Optional(EventStatusSchema),
  q: Type.Optional(Type.String({ maxLength: 200, description: 'Words in the name, type, host or place.' })),
}, closed);
export const AdminEventPageSchema = Type.Object({
  items: Type.Array(Type.Object({ ...ManagedEventSummarySchema.properties, agtUsername: AgtUsername })),
  nextCursor: Nullable(Type.String()),
  counts: Type.Object({ pending: Type.Integer(), published: Type.Integer(), unpublished: Type.Integer(), rejected: Type.Integer() }, { description: 'Of all events.' }),
});
export const AdminEventSchema = Type.Object({ ...ManagedEventSchema.properties, agtUsername: AgtUsername });
export const AdminEventResultSchema = Type.Object({ event: AdminEventSchema, notices: NoNotices });

export const SubmissionSchema = Type.Object({ id: Uuid, status: Type.Literal('pending') });
/** What the ALTCHA widget reads. */
export const CaptchaSchema = Type.Object({
  parameters: Type.Object({}, { additionalProperties: true, description: 'The parameters of an ALTCHA challenge.' }),
  signature: Type.Optional(Type.String()),
});
