/** The shapes of the app's requests and answers. An answer holds only the fields its schema names. */
import { Type } from '@sinclair/typebox';
import { PublicAgtSignInSchema } from '@agt/agt-sign-in/server/status';
import { SEARCH_LIMITS } from '@agt/core/lib/search';
import { DraftRefSchema } from '@agt/core/server/drafts';
import { NoticeSchema, Nullable, Timestamp, Uuid, errorSchemas } from '@agt/core/server/schemas';
import { ARTICLE_SORTS, SORT_ORDERS } from '../src/lib/articleList';
import { TAG_LIMITS } from '../src/lib/tags';
import { ADMIN_ERROR_CODES, ERROR_CODES, FIELD_CODES } from '../src/lib/errors';

export const { errorResponses } = errorSchemas({ errors: [...ERROR_CODES, ...ADMIN_ERROR_CODES], fields: FIELD_CODES });

const Level = Type.Integer({ minimum: 0, maximum: 5, description: 'Readers at this level and above see the article. Visitors read level 0.' });

/** What the app adds to the public settings. */
export const PUBLIC_SETTINGS = {
  iam: PublicAgtSignInSchema,
  siteSubtitle: Type.String(),
  publicBrowsing: Type.Boolean({ description: 'Whether visitors may read (`access.allowPublicBrowsing`).' }),
  newArticleLevel: Level,
};

const Version = Type.Integer({ minimum: 1, description: 'The version the article was read at; `409 article_changed` once it has another.' });

const tagFields = { name: Type.String(), color: Type.String({ description: '`#rrggbb`' }) };
const TagSchema = Type.Object({ id: Uuid, ...tagFields });

const shared = {
  id: Uuid,
  title: Type.String(),
  securityLevel: Level,
  pinned: Type.Boolean(),
  protected: Type.Boolean({ description: 'Only Moderators edit it.' }),
  verified: Type.Boolean({ description: 'A Moderator has checked it.' }),
  thumbnail: Nullable(Type.String({ description: 'The address of an image, `/uploads/<id>.<ext>`.' })),
  tags: Type.Array(TagSchema, { description: 'In the order the writer chose.' }),
  createdBy: Type.String({ description: 'A name, kept as text once the member is deleted.' }),
  updatedBy: Type.String(),
  createdAt: Timestamp,
  updatedAt: Timestamp,
};

const ArticleListItemSchema = Type.Object({ ...shared, excerpt: Type.String({ description: 'The start of the text without its Markdown.' }) });
export const ArticleSchema = Type.Object({
  ...shared,
  body: Type.String({ description: 'Markdown, rendered without raw HTML.' }),
  version: Type.Integer(),
});

export const ArticlePageSchema = Type.Object({
  items: Type.Array(ArticleListItemSchema),
  nextCursor: Nullable(Type.String()),
  total: Type.Integer({ description: 'How many articles the reader may read, or of those, match the search and the filters.' }),
});
export const ArticleListQuery = Type.Object({
  q: Type.Optional(Type.String({ maxLength: SEARCH_LIMITS.q, description: 'Words, all of which the title or the text contains.' })),
  sort: Type.Optional(Type.Union(ARTICLE_SORTS.map((sort) => Type.Literal(sort)), {
    description: '`relevance` only with `q` and `order=desc`. Defaults to `relevance` for a search, else to `updatedAt`.',
  })),
  order: Type.Optional(Type.Union(SORT_ORDERS.map((order) => Type.Literal(order)), { description: 'Goes with `sort`.' })),
  tag: Type.Optional(Type.String({ maxLength: 64, description: 'Only the articles with the tag of this ID.' })),
  level: Type.Optional(Type.Integer({ minimum: 0, maximum: 5, description: 'Only the articles of this security level.' })),
  pinned: Type.Optional(Type.Boolean()),
  protected: Type.Optional(Type.Boolean()),
  verified: Type.Optional(Type.Boolean()),
  cursor: Type.Optional(Type.String({ maxLength: 2000 })),
  limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 100, description: 'Defaults to 12.' })),
}, { additionalProperties: false });

export const InventoryPageSchema = Type.Object({
  items: Type.Array(Type.Object({
    id: Uuid, title: shared.title, securityLevel: shared.securityLevel, pinned: shared.pinned, protected: shared.protected, verified: shared.verified,
    version: Type.Integer(), updatedBy: shared.updatedBy, updatedAt: Timestamp,
  })),
  nextCursor: Nullable(Type.String()),
  total: Type.Integer(),
});
export const StatisticsSchema = Type.Object({
  articles: Type.Integer(),
  levels: Type.Array(Type.Integer(), { description: 'The articles of each security level, from 0 to 5.' }),
  pinned: Type.Integer(), protected: Type.Integer(), verified: Type.Integer(),
  versions: Type.Integer({ description: 'Of all articles together.' }),
  tags: Type.Integer(),
});

/** An ID that no route finds is `404`, whatever its form. */
export const IdParams = Type.Object({ id: Type.String({ maxLength: 64 }) });
export const ArticleVersion = Type.Object({ version: Version }, { additionalProperties: false });
/** What an Editor is writing (`DraftArticle` in `src/lib/articles.ts`). */
export const DraftContentSchema = Type.Object({
  title: Type.String(), body: Type.String(), securityLevel: Level,
  tagIds: Type.Array(Type.String({ maxLength: 64 }), { maxItems: 100 }),
  thumbnail: Type.String({ maxLength: 200, description: 'The address of an uploaded image, or empty.' }),
}, { additionalProperties: false });
/** The rules of the fields are in `src/lib/articles.ts`, which the write page checks too. */
const input = {
  title: Type.String(), body: Type.String(), securityLevel: Level,
  tagIds: Type.Array(Type.String({ maxLength: 64 }), { description: `The IDs of up to ${TAG_LIMITS.forEachArticle} tags.` }),
  thumbnailId: Nullable(Type.String({ maxLength: 64, description: 'The ID of an image that the writer uploaded, or that a version of this article shows.' })),
  draft: Type.Optional(DraftRefSchema),
};
export const ArticleCreateSchema = Type.Object(input, { additionalProperties: false });
export const ArticleReplaceSchema = Type.Object({ ...input, version: Version }, { additionalProperties: false });
export const SavedArticleSchema = Type.Object({ article: ArticleSchema, notices: Type.Array(NoticeSchema) });

const versionFields = {
  version: Type.Integer(),
  current: Type.Boolean({ description: 'Whether it is the article as it is now.' }),
  title: shared.title, securityLevel: shared.securityLevel, pinned: shared.pinned, protected: shared.protected, verified: shared.verified,
  thumbnail: shared.thumbnail,
  tags: Type.Array(TagSchema, { description: 'Without those that have been deleted since.' }),
  updatedBy: shared.updatedBy,
  updatedAt: shared.updatedAt,
};
export const VersionPageSchema = Type.Object({ items: Type.Array(Type.Object(versionFields)), nextCursor: Nullable(Type.Integer()) });
export const ArticleVersionSchema = Type.Object({ ...versionFields, body: Type.String({ description: 'Markdown, rendered without raw HTML.' }) });
export const VersionListQuery = Type.Object({
  cursor: Type.Optional(Type.Integer({ minimum: 1, description: 'The `nextCursor` of the page before.' })),
  limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 100, description: 'Defaults to 50.' })),
}, { additionalProperties: false });
export const VersionParams = Type.Object({ id: IdParams.properties.id, version: Type.Integer({ minimum: 1 }) });

export const TagListSchema = Type.Object({ items: Type.Array(TagSchema) });
/** The rules are in `src/lib/tags.ts`. */
export const TagInputSchema = Type.Object(tagFields, { additionalProperties: false });
export const SavedTagSchema = Type.Object({ tag: TagSchema, notices: Type.Array(NoticeSchema) });

const AnswerValue = Type.Union([Type.Literal('yes'), Type.Literal('no')]);
export const AnswerSchema = Type.Object({ answer: Nullable(AnswerValue) });
export const AnswerInputSchema = Type.Object({ answer: AnswerValue }, { additionalProperties: false });
export const SavedAnswerSchema = Type.Object({ answer: AnswerValue, notices: Type.Array(NoticeSchema) });
export const FeedbackPageSchema = Type.Object({
  items: Type.Array(Type.Object({ id: Uuid, title: shared.title, yes: Type.Integer(), no: Type.Integer() })),
  nextCursor: Nullable(Type.String()),
});
export const FeedbackQuery = Type.Object({
  cursor: Type.Optional(Type.String({ maxLength: 2000 })),
  limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 100, description: 'Defaults to 50.' })),
}, { additionalProperties: false });
