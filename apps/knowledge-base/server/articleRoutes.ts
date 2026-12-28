/** Reading, writing and moderating articles. An article above the reader's level is not found, whatever they ask for. */
import type { FastifyRequest } from 'fastify';
import { coreFieldError } from '@agt/core/lib/errors';
import type { AdminMember, SecurityLevel } from '@agt/core/lib/members';
import { ftsQuery } from '@agt/core/lib/search';
import { isUuidV4 } from '@agt/core/lib/validation';
import { setAudit } from '@agt/core/server/audit';
import { decodeSortedCursor, encodeSortedCursor } from '@agt/core/server/cursor';
import { HttpError } from '@agt/core/server/http';
import { uploadIdsInMarkdown } from '@agt/core/server/markdownUploads';
import { uploadsOwnedBy } from '@agt/core/server/repository/uploads';
import { route } from '@agt/core/server/route';
import type { RouteDefinition } from '@agt/core/server/route';
import { NoContent } from '@agt/core/server/schemas';
import { roleAtLeast } from '../src/lib/api';
import { isListSort, sortOf } from '../src/lib/articleList';
import type { ListSort } from '../src/lib/articleList';
import { FLAG_ACTIONS, articleErrors, canEdit, isModerator } from '../src/lib/articles';
import type { Article, ArticleInput, FlagAction } from '../src/lib/articles';
import { SETTINGS } from './context';
import type { AppContext } from './context';
import * as repo from './repository';
import {
  ArticleCreateSchema, ArticleListQuery, ArticlePageSchema, ArticleParams, ArticleReplaceSchema, ArticleSchema, ArticleVersion, SavedArticleSchema,
} from './schemas';

const PAGE_SIZE = 12;

const FLAG_ROUTES: Record<FlagAction, { operationId: string; summary: string }> = {
  pin: { operationId: 'pinArticle', summary: 'Puts an article before the others in the list (Moderators).' },
  unpin: { operationId: 'unpinArticle', summary: 'Puts a pinned article back in its place (Moderators).' },
  protect: { operationId: 'protectArticle', summary: 'Lets only Moderators edit an article (Moderators).' },
  unprotect: { operationId: 'unprotectArticle', summary: 'Lets every Editor edit an article again (Moderators).' },
  verify: { operationId: 'verifyArticle', summary: 'Marks an article as checked (Moderators).' },
  unverify: { operationId: 'unverifyArticle', summary: 'Removes the mark that an article was checked (Moderators).' },
};

export function articleRoutes(context: AppContext): RouteDefinition[] {
  /** The level a request reads at. A visitor may be asked to sign in first. */
  function readerLevel({ viewer }: FastifyRequest): number {
    if (viewer) return viewer.securityLevel;
    if (!SETTINGS.setting(context, 'access.allowPublicBrowsing')) throw new HttpError(403, 'public_browsing_closed', 'Sign in to read the articles.');
    return 0;
  }

  // Always `context.db`, never a copy of it: a restore puts another database there.
  const found = (id: string, level: number): Article => {
    const article = isUuidV4(id) ? repo.getArticle(context.db, id, level) : null;
    if (!article) throw new HttpError(404, 'not_found', 'Article not found.');
    return article;
  };
  const changed = () => new HttpError(409, 'article_changed', 'Somebody else changed this article meanwhile.');

  /** Hiding a button is not access control: the server checks the role of every write. */
  function editor(member: AdminMember | null | undefined): AdminMember {
    if (!member || !roleAtLeast(member.role, 'Editor')) throw new HttpError(403, 'forbidden', 'Only Editors write articles.');
    return member;
  }
  function moderator(member: AdminMember | null | undefined): AdminMember {
    if (!member || !isModerator(member)) throw new HttpError(403, 'forbidden', 'Only Moderators can do this.');
    return member;
  }

  /**
   * The article as it is stored, or what is wrong with it. A writer adds only images they uploaded, or that a version of
   * this article shows them: any other may be one they should not see.
   */
  function checked(raw: Omit<ArticleInput, 'securityLevel'> & { securityLevel: number }, member: AdminMember, before: Article | null): ArticleInput {
    const input = { title: raw.title.trim(), body: raw.body, securityLevel: raw.securityLevel as SecurityLevel };
    const errors = articleErrors(input, member.securityLevel);
    const known = before ? repo.imagesShown(context.db, before.id, member.securityLevel) : new Set<string>();
    const added = uploadIdsInMarkdown(input.body).filter((id) => !known.has(id));
    const owned = uploadsOwnedBy(context.db, added, member.id);
    if (added.some((id) => !owned.has(id))) errors.push(coreFieldError('body', 'not_allowed', 'The text'));
    if (errors.length > 0) throw new HttpError(400, 'validation_failed', errors[0].message, errors);
    return input;
  }

  const audited = (request: FastifyRequest, { id, title }: Article, details: Record<string, unknown> = {}) =>
    setAudit(request, { targetType: repo.ARTICLE, targetId: id, details: { title, ...details } });

  const flagRoute = (action: FlagAction) => route({
    method: 'POST', url: `/api/member/articles/:id/${action}`, auth: 'member', writesData: true, tag: 'articles', ...FLAG_ROUTES[action],
    schema: { params: ArticleParams, body: ArticleVersion, response: { 200: SavedArticleSchema } },
    handler: async (request) => {
      const member = moderator(request.member);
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
      operationId: 'listArticles', tag: 'articles', summary: 'Lists or searches the articles the reader may read, pinned ones first unless sorted by relevance.',
      schema: { querystring: ArticleListQuery, response: { 200: ArticlePageSchema } },
      handler: async (request) => {
        const { q = '', sort, order, cursor, limit = PAGE_SIZE } = request.query;
        const level = readerLevel(request);
        if ((sort === undefined) !== (order === undefined) || (sort && order && !isListSort({ sort, order }, q))) {
          throw new HttpError(400, 'invalid_request', 'This order is not one of the list\'s.');
        }
        const listSort: ListSort = sortOf({ q, sort: sort && order ? { sort, order } : null });
        const after = decodeSortedCursor(cursor, listSort);
        const match = ftsQuery(q);
        // A search for nothing but signs finds nothing, rather than everything.
        if (q.trim() && !match) return { items: [], nextCursor: null, total: 0 };
        const { items, next, total } = repo.listArticles(context.db, { level, match, sort: listSort, limit, after });
        return { items, nextCursor: next && encodeSortedCursor(listSort, next), total };
      },
    }),

    route({
      method: 'GET', url: '/api/articles/:id', auth: 'viewer', writesData: false,
      operationId: 'getArticle', tag: 'articles', summary: 'Returns an article with its text.',
      schema: { params: ArticleParams, response: { 200: ArticleSchema } },
      handler: async (request) => found(request.params.id, readerLevel(request)),
    }),

    route({
      method: 'POST', url: '/api/member/articles', auth: 'member', writesData: true,
      operationId: 'createArticle', tag: 'articles', summary: 'Creates an article at the writer\'s security level or below (Editors).',
      schema: { body: ArticleCreateSchema, response: { 201: SavedArticleSchema } },
      handler: async (request, reply) => {
        const member = editor(request.member);
        const article = repo.insertArticle(context.db, checked(request.body, member, null), member);
        audited(request, article);
        return reply.code(201).send({ article, notices: [] });
      },
    }),

    route({
      method: 'PUT', url: '/api/member/articles/:id', auth: 'member', writesData: true,
      operationId: 'replaceArticle', tag: 'articles',
      summary: 'Replaces an article\'s title, text and level at the version it was read at (Editors; Moderators if it is protected).',
      schema: { params: ArticleParams, body: ArticleReplaceSchema, response: { 200: SavedArticleSchema } },
      handler: async (request) => {
        const member = editor(request.member);
        const before = found(request.params.id, member.securityLevel);
        audited(request, before);
        if (!canEdit(member, before)) throw new HttpError(403, 'forbidden', 'Only Moderators edit a protected article.');
        if (before.version !== request.body.version) throw changed();
        const input = checked(request.body, member, before);
        // Names of changed fields, never what was written.
        const fields = (['title', 'body', 'securityLevel'] as const).filter((field) => before[field] !== input[field]);
        // Saving what is there already makes no version.
        const article = fields.length === 0 ? before : repo.updateArticle(context.db, before.id, before.version, input, member);
        if (!article) throw changed();
        audited(request, article, { fields });
        return { article, notices: [] };
      },
    }),

    ...(Object.keys(FLAG_ACTIONS) as FlagAction[]).map(flagRoute),

    route({
      method: 'DELETE', url: '/api/member/articles/:id', auth: 'member', writesData: true,
      operationId: 'deleteArticle', tag: 'articles', summary: 'Deletes an article with its history at the version it was read at (Moderators).',
      schema: { params: ArticleParams, querystring: ArticleVersion, response: { 204: NoContent } },
      handler: async (request, reply) => {
        const member = moderator(request.member);
        const article = found(request.params.id, member.securityLevel);
        audited(request, article);
        if (!repo.deleteArticle(context.db, article.id, request.query.version)) throw changed();
        return reply.code(204).send(null);
      },
    }),
  ];
}
