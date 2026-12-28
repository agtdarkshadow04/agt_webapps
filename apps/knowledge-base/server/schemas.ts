/** The shapes of the app's requests and answers. An answer holds only the fields its schema names. */
import { Type } from '@sinclair/typebox';
import { PublicAgtSignInSchema } from '@agt/agt-sign-in/server/status';
import { SEARCH_LIMITS } from '@agt/core/lib/search';
import { NoticeSchema, Nullable, Timestamp, Uuid, errorSchemas } from '@agt/core/server/schemas';
import { ARTICLE_SORTS, SORT_ORDERS } from '../src/lib/articleList';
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

const shared = {
  id: Uuid,
  title: Type.String(),
  securityLevel: Level,
  pinned: Type.Boolean(),
  protected: Type.Boolean({ description: 'Only Moderators edit it.' }),
  verified: Type.Boolean({ description: 'A Moderator has checked it.' }),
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
  total: Type.Integer({ description: 'How many articles the reader may read, or of those, match the search.' }),
});
export const ArticleListQuery = Type.Object({
  q: Type.Optional(Type.String({ maxLength: SEARCH_LIMITS.q, description: 'Words, all of which the title or the text contains.' })),
  sort: Type.Optional(Type.Union(ARTICLE_SORTS.map((sort) => Type.Literal(sort)), {
    description: '`relevance` only with `q` and `order=desc`. Defaults to `relevance` for a search, else to `updatedAt`.',
  })),
  order: Type.Optional(Type.Union(SORT_ORDERS.map((order) => Type.Literal(order)), { description: 'Goes with `sort`.' })),
  cursor: Type.Optional(Type.String({ maxLength: 2000 })),
  limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 100, description: 'Defaults to 12.' })),
}, { additionalProperties: false });

export const ArticleParams = Type.Object({ id: Type.String({ maxLength: 64 }) });
export const ArticleVersion = Type.Object({ version: Version }, { additionalProperties: false });
/** The rules of the fields are in `src/lib/articles.ts`, which the write page checks too. */
const input = { title: Type.String(), body: Type.String(), securityLevel: Level };
export const ArticleCreateSchema = Type.Object(input, { additionalProperties: false });
export const ArticleReplaceSchema = Type.Object({ ...input, version: Version }, { additionalProperties: false });
export const SavedArticleSchema = Type.Object({ article: ArticleSchema, notices: Type.Array(NoticeSchema) });
