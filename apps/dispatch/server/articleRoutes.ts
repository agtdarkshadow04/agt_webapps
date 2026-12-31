/**
 * Reading articles and managing categories (#7, docs/PLAN.md §5.3, §6, §9).
 *
 * The article routes are `viewer` routes (`server/authentication.ts`): a visitor reads level 0, a signed-in member
 * reads at their own security level. An article above it, or one that is not published, is invisible everywhere:
 * lists leave it out and `GET /api/articles/{id}` answers `404 not_found`, exactly as for an ID that does not exist.
 * Only Chief Editors manage categories (`403 forbidden` otherwise; the server decides, not the UI).
 */
import type { FastifyRequest } from 'fastify';
import { Type } from '@sinclair/typebox';
import { roleAtLeast } from '../src/lib/api';
import { isIsoDate } from '@agt/core/lib/datetime';
import type { AdminMember } from '@agt/core/lib/members';
import { daysBefore, utcToday } from '../src/lib/articles';
import { fieldError } from '../src/lib/errors';
import { isUuidV4 } from '@agt/core/lib/validation';
import { categoryNameError, civilizationNameError } from '../src/lib/validation';
import { setAudit } from '@agt/core/server/audit';
import type { AppContext } from './context';
import { setting } from './context';
import { HttpError } from '@agt/core/server/http';
import { route } from '@agt/core/server/route';
import type { RouteDefinition } from '@agt/core/server/route';
import * as repo from './repository';
import { NoContent } from '@agt/core/server/schemas';
import {
  ArticlePageSchema, ArticleSchema, CategoryCreateSchema, CategoryListSchema, CategoryOrderSchema, CategoryReplaceSchema,
  CategoryResultSchema, CivilizationCreateSchema, CivilizationResultSchema, FrontPageSchema, ManagedCategoryListSchema,
  ManualCivilizationListSchema, OlderArticlesQuery,
} from './schemas';
import { deleteCivilization } from './civilizations';

const IdParams = Type.Object({ id: Type.String({ maxLength: 64 }) }, { additionalProperties: false });

const notFound = () => new HttpError(404, 'not_found', 'Article not found.');
const categoryNotFound = () => new HttpError(404, 'not_found', 'Category not found.');

/** The security level the request reads at: the member's own, or 0 for a visitor (plan §3). */
export const readerLevel = (request: FastifyRequest): number => request.viewer?.securityLevel ?? 0;

/** The first release date the front page covers: the last `news.frontPageDays` days, today included (plan §6). */
export const frontPageSince = (days: number, today = utcToday()): string => daysBefore(today, days - 1);

/** API-8: the older-articles cursor, opaque to clients. */
export const encodeArticleCursor = (position: repo.ArticlePosition) =>
  Buffer.from(JSON.stringify([position.releaseDate, position.id])).toString('base64url');

export function decodeArticleCursor(cursor: string): repo.ArticlePosition | null {
  try {
    const value: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    // An empty ID is the start of a day (`ArticlePosition`): the front page hands that out when it was not cut short.
    if (Array.isArray(value) && value.length === 2 && typeof value[0] === 'string' && isIsoDate(value[0])
      && typeof value[1] === 'string' && (value[1] === '' || isUuidV4(value[1]))) {
      return { releaseDate: value[0], id: value[1] };
    }
  } catch {
    // An unreadable cursor is a wrong one.
  }
  return null;
}

function requireChiefEditor(request: FastifyRequest): AdminMember {
  const member = request.member;
  if (!member || !roleAtLeast(member.role, 'Chief Editor')) {
    throw new HttpError(403, 'forbidden', 'Only Chief Editors manage categories and civilizations added by hand.');
  }
  return member;
}

function validation(errors: ReturnType<typeof fieldError>[]): never {
  throw new HttpError(400, 'validation_failed', errors[0].message, errors);
}

/** The trimmed name, or a validation error: the shared rule, then unique ignoring case. */
function checkedName(context: AppContext, raw: string, exceptId?: string): string {
  const problem = categoryNameError(raw);
  if (problem) validation([problem]);
  const name = raw.trim();
  if (repo.categoryNameTaken(context.db, name, exceptId)) validation([fieldError('name', 'duplicate', 'The name')]);
  return name;
}

export function articleRoutes(context: AppContext): RouteDefinition[] {
  return [
    // ------------------------------------------------------------------ reading (plan §6)
    route({
      method: 'GET', url: '/api/articles/front-page', auth: 'viewer', writesData: false,
      operationId: 'getFrontPage', tag: 'articles',
      summary: 'Returns the pinned article and the articles released in the last news.frontPageDays days, newest first.',
      schema: { response: { 200: FrontPageSchema } },
      handler: async (request) => {
        const since = frontPageSince(setting(context, 'news.frontPageDays'));
        const { pinned, articles, older } = repo.frontPageArticles(context.db, readerLevel(request), since);
        return { pinned, articles, since, olderCursor: older ? encodeArticleCursor(older) : null };
      },
    }),

    route({
      method: 'GET', url: '/api/articles/older', auth: 'viewer', writesData: false,
      operationId: 'listOlderArticles', tag: 'articles',
      summary: 'Pages through the articles after the front page\'s, newest first, from its olderCursor.',
      schema: { querystring: OlderArticlesQuery, response: { 200: ArticlePageSchema } },
      handler: async (request) => {
        const after = decodeArticleCursor(request.query.cursor);
        if (!after) throw new HttpError(400, 'invalid_request', 'The cursor is not valid.');
        const limit = request.query.limit ?? setting(context, 'news.pageSize');
        const page = repo.olderArticles(context.db, { level: readerLevel(request), after, limit });
        return { items: page.items, nextCursor: page.next ? encodeArticleCursor(page.next) : null };
      },
    }),

    route({
      method: 'GET', url: '/api/articles/:id', auth: 'viewer', writesData: false,
      operationId: 'getArticle', tag: 'articles',
      summary: 'Returns one published article the reader may read; 404 for any other.',
      schema: { params: IdParams, response: { 200: ArticleSchema } },
      handler: async (request) => {
        const id = request.params.id.toLowerCase();
        if (!isUuidV4(id)) throw notFound();
        const article = repo.readableArticle(context.db, id, readerLevel(request));
        if (!article) throw notFound();
        return article;
      },
    }),

    route({
      method: 'GET', url: '/api/categories', auth: 'none', writesData: false,
      operationId: 'listCategories', tag: 'articles',
      summary: 'Lists the active categories in their order.',
      schema: { response: { 200: CategoryListSchema } },
      handler: async () => ({ items: repo.listCategories(context.db, true) }),
    }),

    // ------------------------------------------------------------------ categories (Chief Editors, plan §5.3)
    route({
      method: 'GET', url: '/api/member/categories', auth: 'member', writesData: false,
      operationId: 'listManagedCategories', tag: 'articles',
      summary: 'Lists every category, retired ones included, with versions and article counts (Chief Editors).',
      schema: { response: { 200: ManagedCategoryListSchema } },
      handler: async (request) => {
        requireChiefEditor(request);
        return { items: repo.listManagedCategories(context.db) };
      },
    }),

    route({
      method: 'POST', url: '/api/member/categories', auth: 'member', writesData: true,
      operationId: 'createCategory', tag: 'articles',
      summary: 'Adds an active category at the end of the order (Chief Editors).',
      schema: { body: CategoryCreateSchema, response: { 201: CategoryResultSchema } },
      handler: async (request, reply) => {
        requireChiefEditor(request);
        const name = checkedName(context, request.body.name);
        const id = repo.insertCategory(context.db, name);
        setAudit(request, { targetType: 'category', targetId: id, details: { name } });
        reply.code(201);
        return { category: repo.getManagedCategory(context.db, id)!, notices: [] };
      },
    }),

    // A civilization the directory lacks, added by hand (plan §2, §5.3): offered at once, and a sync never touches it.
    route({
      method: 'POST', url: '/api/member/civilizations', auth: 'member', writesData: true,
      operationId: 'createCivilization', tag: 'articles',
      summary: 'Adds a civilization by hand, offered in the article form at once (Chief Editors).',
      description: 'A name an offered civilization already has, ignoring case, is refused with the field code `duplicate`; '
        + 'one the list has but does not offer, with `not_offered`: the Admin selects it in the Civilizations tab.',
      schema: { body: CivilizationCreateSchema, response: { 201: CivilizationResultSchema } },
      handler: async (request, reply) => {
        requireChiefEditor(request);
        const problem = civilizationNameError(request.body.name);
        if (problem) validation([problem]);
        const name = request.body.name.trim();
        const existing = repo.civilizationWithName(context.db, name);
        if (existing) {
          validation([existing.selected
            ? fieldError('name', 'duplicate', 'The name')
            : fieldError('name', 'not_offered', 'The civilization is on the list but not offered: the Admin selects it')]);
        }
        const id = repo.insertManualCivilization(context.db, name);
        setAudit(request, { targetType: 'civilization', targetId: id, details: { name } });
        reply.code(201);
        return { civilization: { id, name }, notices: [] };
      },
    }),

    route({
      method: 'GET', url: '/api/member/civilizations/manual', auth: 'member', writesData: false,
      operationId: 'listManualCivilizations', tag: 'articles',
      summary: 'Lists the civilizations added by hand, with whether they are offered and whether an article names them (Chief Editors).',
      schema: { response: { 200: ManualCivilizationListSchema } },
      handler: async (request) => {
        requireChiefEditor(request);
        return { items: repo.manualCivilizations(context.db) };
      },
    }),

    route({
      method: 'DELETE', url: '/api/member/civilizations/:id', auth: 'member', writesData: true,
      operationId: 'deleteCivilization', tag: 'articles',
      summary: 'Deletes a civilization added by hand that no article names, such as a mistyped one (Chief Editors).',
      description: '`409 civilization_from_directory` for an entry of the directory (the Admin clears it instead), '
        + '`409 civilization_in_use` while an article of any status names it.',
      schema: { params: IdParams, response: { 204: NoContent } },
      handler: async (request, reply) => {
        requireChiefEditor(request);
        deleteCivilization(context, request, request.params.id);
        return reply.status(204).send(null);
      },
    }),

    // Registered before `/:id` so the static path wins (Fastify prefers static segments anyway).
    route({
      method: 'PUT', url: '/api/member/categories/order', auth: 'member', writesData: true,
      operationId: 'reorderCategories', tag: 'articles',
      summary: 'Puts the categories in a new order; the list must hold every category once (Chief Editors).',
      schema: { body: CategoryOrderSchema, response: { 200: ManagedCategoryListSchema } },
      handler: async (request) => {
        requireChiefEditor(request);
        const ids = request.body.ids.map((id) => id.toLowerCase());
        const current = repo.listManagedCategories(context.db).map((category) => category.id);
        const complete = ids.length === current.length && new Set(ids).size === ids.length
          && ids.every((id) => current.includes(id));
        if (!complete) throw new HttpError(409, 'conflict', 'The categories changed: reload them and try again.');
        repo.reorderCategories(context.db, ids);
        setAudit(request, { targetType: 'category', details: { reordered: ids.length } });
        return { items: repo.listManagedCategories(context.db) };
      },
    }),

    route({
      method: 'PUT', url: '/api/member/categories/:id', auth: 'member', writesData: true,
      operationId: 'replaceCategory', tag: 'articles',
      summary: 'Renames, retires or restores a category at its version (Chief Editors).',
      schema: { params: IdParams, body: CategoryReplaceSchema, response: { 200: CategoryResultSchema } },
      handler: async (request) => {
        requireChiefEditor(request);
        const id = request.params.id.toLowerCase();
        const existing = isUuidV4(id) ? repo.getManagedCategory(context.db, id) : null;
        if (!existing) throw categoryNotFound();
        const name = checkedName(context, request.body.name, id);
        const { active, version } = request.body;
        if (!repo.updateCategory(context.db, id, version, { name, active })) {
          throw new HttpError(409, 'conflict', 'Someone else changed this category: reload it and try again.');
        }
        const changed = [...(name !== existing.name ? ['name'] : []), ...(active !== existing.active ? ['active'] : [])];
        setAudit(request, { targetType: 'category', targetId: id, details: { name, changed } });
        return { category: repo.getManagedCategory(context.db, id)!, notices: [] };
      },
    }),
  ];
}
