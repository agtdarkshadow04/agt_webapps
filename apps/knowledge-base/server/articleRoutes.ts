/** Reading, writing and moderating articles. An article above the reader's level is not found, whatever they ask for. */
import type { Static } from '@sinclair/typebox';
import type { FastifyRequest } from 'fastify';
import { coreFieldError } from '@agt/core/lib/errors';
import type { AdminMember, SecurityLevel } from '@agt/core/lib/members';
import { ftsQuery } from '@agt/core/lib/search';
import { isUuidV4 } from '@agt/core/lib/validation';
import { setAudit } from '@agt/core/server/audit';
import { decodeSortedCursor, encodeSortedCursor } from '@agt/core/server/cursor';
import { HttpError } from '@agt/core/server/http';
import { uploadIdsInMarkdown } from '@agt/core/server/markdownUploads';
import { finishDraft } from '@agt/core/server/repository/drafts';
import { getUpload, uploadsOwnedBy } from '@agt/core/server/repository/uploads';
import { route } from '@agt/core/server/route';
import type { RouteDefinition } from '@agt/core/server/route';
import { NoContent } from '@agt/core/server/schemas';
import { isListSort, sortOf } from '../src/lib/articleList';
import type { ListSort } from '../src/lib/articleList';
import { FLAG_ACTIONS, articleErrors, canEdit, thumbnailIdOf } from '../src/lib/articles';
import type { Article, ArticleInput, ArticleVersion as EarlierVersion, FlagAction } from '../src/lib/articles';
import { editor, moderator, readerLevel } from './access';
import type { AppContext } from './context';
import * as repo from './repository';
import {
  ArticleCreateSchema, ArticleListQuery, ArticlePageSchema, IdParams, ArticleReplaceSchema, ArticleSchema, ArticleVersion, ArticleVersionSchema,
  InventoryPageSchema, SavedArticleSchema, StatisticsSchema, VersionListQuery, VersionPageSchema, VersionParams,
} from './schemas';

const PAGE_SIZE = 12;
const VERSIONS_PAGE_SIZE = 50;

const FLAG_ROUTES: Record<FlagAction, { operationId: string; summary: string }> = {
  pin: { operationId: 'pinArticle', summary: 'Puts an article before the others in the list (Moderators).' },
  unpin: { operationId: 'unpinArticle', summary: 'Puts a pinned article back in its place (Moderators).' },
  protect: { operationId: 'protectArticle', summary: 'Lets only Moderators edit an article (Moderators).' },
  unprotect: { operationId: 'unprotectArticle', summary: 'Lets every Editor edit an article again (Moderators).' },
  verify: { operationId: 'verifyArticle', summary: 'Marks an article as checked (Moderators).' },
  unverify: { operationId: 'unverifyArticle', summary: 'Removes the mark that an article was checked (Moderators).' },
};

export function articleRoutes(context: AppContext): RouteDefinition[] {
  // Always `context.db`, never a copy of it: a restore puts another database there.
  const found = (id: string, level: number): Article => {
    const article = isUuidV4(id) ? repo.getArticle(context.db, id, level) : null;
    if (!article) throw new HttpError(404, 'not_found', 'Article not found.');
    return article;
  };
  const foundVersion = (article: Article, version: number, level: number): EarlierVersion => {
    const earlier = repo.getVersion(context.db, article.id, version, level);
    if (!earlier) throw new HttpError(404, 'not_found', 'Version not found.');
    return earlier;
  };
  const changed = () => new HttpError(409, 'article_changed', 'Somebody else changed this article meanwhile.');

  /**
   * The article as it is stored, or what is wrong with it. A writer adds only images they uploaded, or that a version of
   * this article shows them: any other may be one they should not see.
   */
  function checked(raw: Omit<ArticleInput, 'securityLevel'> & { securityLevel: number }, member: AdminMember, before: Article | null): ArticleInput {
    const input = {
      title: raw.title.trim(), body: raw.body, securityLevel: raw.securityLevel as SecurityLevel, tagIds: raw.tagIds,
      // Fastify has made an empty text of null.
      thumbnailId: raw.thumbnailId || null,
    };
    const errors = articleErrors(input, member.securityLevel);
    const known = before ? repo.imagesShown(context.db, before.id, member.securityLevel) : new Set<string>();
    const added = uploadIdsInMarkdown(input.body).filter((id) => !known.has(id));
    const owned = uploadsOwnedBy(context.db, added, member.id);
    if (added.some((id) => !owned.has(id))) errors.push(coreFieldError('body', 'not_allowed', 'The text'));
    const { thumbnailId } = input;
    if (thumbnailId !== null && (!getUpload(context.db, thumbnailId) || !(known.has(thumbnailId) || uploadsOwnedBy(context.db, [thumbnailId], member.id).has(thumbnailId)))) {
      errors.push(coreFieldError('thumbnailId', 'not_allowed', 'The thumbnail'));
    }
    // Also a tag that somebody deleted meanwhile.
    if (!repo.areTags(context.db, input.tagIds)) errors.push(coreFieldError('tagIds', 'not_allowed', 'The list of tags'));
    if (errors.length > 0) throw new HttpError(400, 'validation_failed', errors[0].message, errors);
    return input;
  }

  /** A page of the articles up to this level. */
  function listed(level: number, { q = '', sort, order, cursor, limit = PAGE_SIZE, ...filters }: Static<typeof ArticleListQuery>) {
    if ((sort === undefined) !== (order === undefined) || (sort && order && !isListSort({ sort, order }, q))) {
      throw new HttpError(400, 'invalid_request', 'This order is not one of the list\'s.');
    }
    const listSort: ListSort = sortOf({ q, sort: sort && order ? { sort, order } : null });
    const after = decodeSortedCursor(cursor, listSort);
    const match = ftsQuery(q);
    // A search for nothing but signs finds nothing, rather than everything.
    if (q.trim() && !match) return { items: [], nextCursor: null, total: 0 };
    const { items, next, total } = repo.listArticles(context.db, { level, match, filters, sort: listSort, limit, after });
    return { items, nextCursor: next && encodeSortedCursor(listSort, next), total };
  }

  const audited = (request: FastifyRequest, { id, title }: Article, details: Record<string, unknown> = {}) =>
    setAudit(request, { targetType: repo.ARTICLE, targetId: id, details: { title, ...details } });

  const flagRoute = (action: FlagAction) => route({
    method: 'POST', url: `/api/member/articles/:id/${action}`, auth: 'member', writesData: true, tag: 'articles', ...FLAG_ROUTES[action],
    schema: { params: IdParams, body: ArticleVersion, response: { 200: SavedArticleSchema } },
    handler: async (request) => {
      const member = moderator(request);
      const before = found(request.params.id, member.securityLevel);
      audited(request, before);
      if (before.version !== request.body.version) throw changed();
      const { flag, value } = FLAG_ACTIONS[action];
      const article = before[flag] === value ? before : repo.setFlag(context.db, before.id, before.version, flag, value, member);
      if (!article) throw changed();
      return { article, notices: [] };
    },
  });

  return [
    route({
      method: 'GET', url: '/api/articles', auth: 'viewer', writesData: false,
      operationId: 'listArticles', tag: 'articles', summary: 'Lists, searches or filters the articles the reader may read, pinned ones first unless sorted by relevance.',
      schema: { querystring: ArticleListQuery, response: { 200: ArticlePageSchema } },
      handler: async (request) => listed(readerLevel(context, request), request.query),
    }),

    route({
      method: 'GET', url: '/api/admin/articles', auth: 'admin', writesData: false,
      operationId: 'listInventory', tag: 'admin', summary: 'Lists, searches or filters the articles of every security level, without their text.',
      schema: { querystring: ArticleListQuery, response: { 200: InventoryPageSchema } },
      handler: async (request) => listed(5, request.query),
    }),

    route({
      method: 'GET', url: '/api/admin/statistics', auth: 'admin', writesData: false,
      operationId: 'getStatistics', tag: 'admin', summary: 'Counts the articles, their versions and the tags.',
      schema: { response: { 200: StatisticsSchema } },
      handler: async () => repo.statistics(context.db),
    }),

    route({
      method: 'GET', url: '/api/articles/:id', auth: 'viewer', writesData: false,
      operationId: 'getArticle', tag: 'articles', summary: 'Returns an article with its text.',
      schema: { params: IdParams, response: { 200: ArticleSchema } },
      handler: async (request) => found(request.params.id, readerLevel(context, request)),
    }),

    route({
      method: 'POST', url: '/api/member/articles', auth: 'member', writesData: true,
      operationId: 'createArticle', tag: 'articles', summary: 'Creates an article at the writer\'s security level or below (Editors).',
      schema: { body: ArticleCreateSchema, response: { 201: SavedArticleSchema } },
      handler: async (request, reply) => {
        const member = editor(request);
        const { draft, ...written } = request.body;
        const input = checked(written, member, null);
        const article = context.db.transaction(() => {
          if (draft) finishDraft(context.db, draft, member.id);
          return repo.insertArticle(context.db, input, member);
        })();
        audited(request, article);
        return reply.code(201).send({ article, notices: [] });
      },
    }),

    route({
      method: 'PUT', url: '/api/member/articles/:id', auth: 'member', writesData: true,
      operationId: 'replaceArticle', tag: 'articles',
      summary: 'Replaces an article\'s title, text, level, tags and thumbnail at the version it was read at (Editors; Moderators if it is protected).',
      schema: { params: IdParams, body: ArticleReplaceSchema, response: { 200: SavedArticleSchema } },
      handler: async (request) => {
        const member = editor(request);
        const before = found(request.params.id, member.securityLevel);
        audited(request, before);
        if (!canEdit(member, before)) throw new HttpError(403, 'forbidden', 'Only Moderators edit a protected article.');
        if (before.version !== request.body.version) throw changed();
        const input = checked(request.body, member, before);
        // Names of changed fields, never what was written.
        const fields: (keyof ArticleInput)[] = (['title', 'body', 'securityLevel'] as const).filter((field) => before[field] !== input[field]);
        if (before.tags.map(({ id }) => id).join() !== input.tagIds.join()) fields.push('tagIds');
        if (thumbnailIdOf(before) !== input.thumbnailId) fields.push('thumbnailId');
        const { draft } = request.body;
        const article = context.db.transaction(() => {
          // Saving what is there already makes no version.
          const saved = fields.length === 0 ? before : repo.updateArticle(context.db, before.id, before.version, input, member);
          if (saved && draft) finishDraft(context.db, draft, member.id);
          return saved;
        })();
        if (!article) throw changed();
        audited(request, article, { fields });
        return { article, notices: [] };
      },
    }),

    ...(Object.keys(FLAG_ACTIONS) as FlagAction[]).map(flagRoute),

    route({
      method: 'GET', url: '/api/member/articles/:id/versions', auth: 'member', writesData: false,
      operationId: 'listArticleVersions', tag: 'articles', summary: 'Lists the versions of an article at or below the member\'s level, newest first.',
      schema: { params: IdParams, querystring: VersionListQuery, response: { 200: VersionPageSchema } },
      handler: async (request) => {
        const { securityLevel: level } = editor(request);
        const { id } = found(request.params.id, level);
        const { cursor = null, limit = VERSIONS_PAGE_SIZE } = request.query;
        const versions = repo.listVersions(context.db, id, { level, before: cursor, limit: limit + 1 });
        const items = versions.slice(0, limit);
        return { items, nextCursor: versions.length > limit ? items.at(-1)!.version : null };
      },
    }),

    route({
      method: 'GET', url: '/api/member/articles/:id/versions/:version', auth: 'member', writesData: false,
      operationId: 'getArticleVersion', tag: 'articles', summary: 'Returns a version of an article with its text.',
      schema: { params: VersionParams, response: { 200: ArticleVersionSchema } },
      handler: async (request) => {
        const { securityLevel } = editor(request);
        return foundVersion(found(request.params.id, securityLevel), request.params.version, securityLevel);
      },
    }),

    route({
      method: 'POST', url: '/api/member/articles/:id/versions/:version/restore', auth: 'member', writesData: true,
      operationId: 'restoreArticleVersion', tag: 'articles',
      summary: 'Makes an earlier version of an article the newest one, with its level, tags, thumbnail and marks (Moderators).',
      schema: { params: VersionParams, body: ArticleVersion, response: { 200: SavedArticleSchema } },
      handler: async (request) => {
        const member = moderator(request);
        const before = found(request.params.id, member.securityLevel);
        const earlier = foundVersion(before, request.params.version, member.securityLevel);
        audited(request, before, { restored: earlier.version });
        if (before.version !== request.body.version) throw changed();
        // The newest version is there already.
        const article = earlier.current ? before : repo.restoreVersion(context.db, before.id, before.version, earlier, member);
        if (!article) throw changed();
        return { article, notices: [] };
      },
    }),

    route({
      method: 'DELETE', url: '/api/member/articles/:id', auth: 'member', writesData: true,
      operationId: 'deleteArticle', tag: 'articles', summary: 'Deletes an article with its history at the version it was read at (Moderators).',
      schema: { params: IdParams, querystring: ArticleVersion, response: { 204: NoContent } },
      handler: async (request, reply) => {
        const member = moderator(request);
        const article = found(request.params.id, member.securityLevel);
        audited(request, article);
        if (!repo.deleteArticle(context.db, article.id, request.query.version)) throw changed();
        return reply.code(204).send(null);
      },
    }),
  ];
}
