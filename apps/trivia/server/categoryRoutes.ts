/** Managing the categories, for Moderators. */
import type { FastifyRequest } from 'fastify';
import { isUuidV4, nameKey } from '@agt/core/lib/validation';
import { setAudit } from '@agt/core/server/audit';
import { HttpError } from '@agt/core/server/http';
import { uploadsOwnedBy } from '@agt/core/server/repository/uploads';
import { route } from '@agt/core/server/route';
import type { RouteDefinition } from '@agt/core/server/route';
import { NoContent } from '@agt/core/server/schemas';
import { categoryError, changedCategoryFields, checkCategory, questionsIn } from '../src/lib/categories';
import type { CategoryInput, ManagedCategory } from '../src/lib/categories';
import type { FieldError } from '../src/lib/errors';
import { isReviewer } from '../src/lib/questionAccess';
import type { AppContext } from './context';
import * as repo from './repository/categories';
import {
  CategoryInputSchema, CategoryParams, CategoryReplaceSchema, CategoryResultSchema, FeatureCategorySchema, ManagedCategoryListSchema, MoveQuestionsSchema,
  MovedQuestionsSchema, QuestionVersionQuery,
} from './schemas';

const TAG = 'categories';
const URL = '/api/member/categories';

const conflict = () => new HttpError(409, 'conflict', 'The category has changed meanwhile. Load it again.');

function refuse(errors: FieldError[]): void {
  if (errors.length > 0) throw new HttpError(400, 'validation_failed', 'The category is not complete or has mistakes.', errors);
}

export function categoryRoutes({ db }: AppContext): RouteDefinition[] {
  function moderatorOf({ member }: FastifyRequest) {
    if (!isReviewer(member!)) throw new HttpError(403, 'forbidden', 'Only Moderators manage the categories.');
    return member!;
  }

  const byId = (id: string): ManagedCategory | undefined => (isUuidV4(id) ? repo.managedCategories(db, id.toLowerCase())[0] : undefined);
  function find(id: string): ManagedCategory {
    const category = byId(id);
    if (!category) throw new HttpError(404, 'not_found', 'There is no such category.');
    return category;
  }

  /** The category as it is stored. Its cover is the one that it has already, or an image that the member uploaded. */
  function checked(memberId: string, raw: CategoryInput, before: ManagedCategory | null): CategoryInput {
    const { category, errors } = checkCategory(raw);
    const { coverImageId } = category;
    const others = repo.listCategories(db).filter(({ id }) => id !== before?.id);
    const taken = (['shortName', 'name'] as const).filter((field) => others.some((other) => nameKey(other[field]) === nameKey(category[field])));
    const knownImage = coverImageId === null || coverImageId === before?.coverImageId || uploadsOwnedBy(db, [coverImageId], memberId).has(coverImageId);
    refuse([...errors, ...taken.map((field) => categoryError(field, 'duplicate')), ...(knownImage ? [] : [categoryError('coverImageId', 'not_allowed')])]);
    return category;
  }

  const audited = (request: FastifyRequest, { id, shortName }: { id: string; shortName: string }, more: Record<string, unknown> = {}) =>
    setAudit(request, { targetType: 'category', targetId: id, details: { shortName, ...more } });

  return [
    route({
      method: 'GET', url: URL, auth: 'member', writesData: false,
      operationId: 'listManagedCategories', tag: TAG, summary: 'Lists every category in the order of the players, with its questions by status.',
      schema: { response: { 200: ManagedCategoryListSchema } },
      handler: async (request) => {
        moderatorOf(request);
        return { items: repo.managedCategories(db), nextCursor: null };
      },
    }),

    route({
      method: 'POST', url: URL, auth: 'member', writesData: true,
      operationId: 'createCategory', tag: TAG, summary: 'Creates a category.',
      description: 'Players can choose it once it has approved questions.',
      schema: { body: CategoryInputSchema, response: { 201: CategoryResultSchema } },
      handler: async (request, reply) => {
        const input = checked(moderatorOf(request).id, request.body as CategoryInput, null);
        const { id } = repo.insertCategory(db, input);
        audited(request, { ...input, id });
        return reply.code(201).send({ category: find(id), notices: [] });
      },
    }),

    route({
      method: 'PUT', url: `${URL}/:id`, auth: 'member', writesData: true,
      operationId: 'replaceCategory', tag: TAG, summary: 'Replaces what a category says.',
      description: 'Links with the former short name no longer lead to it.',
      schema: { params: CategoryParams, body: CategoryReplaceSchema, response: { 200: CategoryResultSchema } },
      handler: async (request) => {
        const member = moderatorOf(request);
        const { version, ...raw } = request.body;
        const before = find(request.params.id);
        if (before.version !== version) throw conflict();
        const input = checked(member.id, raw as CategoryInput, before);
        if (!repo.updateCategory(db, before.id, version, input)) throw conflict();
        audited(request, { ...input, id: before.id }, { changed: changedCategoryFields(before, input) });
        return { category: find(before.id), notices: [] };
      },
    }),

    route({
      method: 'DELETE', url: `${URL}/:id`, auth: 'member', writesData: true,
      operationId: 'deleteCategory', tag: TAG, summary: 'Deletes a category without questions: `409 category_not_empty` otherwise.',
      schema: { params: CategoryParams, querystring: QuestionVersionQuery, response: { 204: NoContent } },
      handler: async (request, reply) => {
        moderatorOf(request);
        const category = find(request.params.id);
        const count = questionsIn(category);
        if (count > 0) throw new HttpError(409, 'category_not_empty', 'The category still has questions.', undefined, { count });
        if (!repo.deleteCategory(db, category.id, request.query.version)) throw conflict();
        audited(request, category);
        return reply.code(204).send(null);
      },
    }),

    route({
      method: 'POST', url: `${URL}/:id/move-questions`, auth: 'member', writesData: true,
      operationId: 'moveQuestions', tag: TAG, summary: 'Moves every question of a category to another one, whatever its status.',
      description: 'Saved results stay with the category they were played in.',
      schema: { params: CategoryParams, body: MoveQuestionsSchema, response: { 200: MovedQuestionsSchema } },
      handler: async (request) => {
        const member = moderatorOf(request);
        const source = find(request.params.id);
        const { targetCategoryId } = request.body;
        if (!targetCategoryId.trim()) refuse([categoryError('targetCategoryId', 'required')]);
        const target = byId(targetCategoryId);
        if (!target || target.id === source.id) throw new HttpError(400, 'validation_failed', 'Choose another category.', [categoryError('targetCategoryId', 'not_allowed')]);
        const result = repo.moveQuestions(db, source.id, target.id, member.id);
        audited(request, source, { to: target.shortName, moved: result.moved });
        return result;
      },
    }),

    route({
      method: 'PUT', url: '/api/member/featured-category', auth: 'member', writesData: true,
      operationId: 'featureCategory', tag: TAG, summary: 'Puts a category on the home page, or goes back to another one each day.',
      description: 'One without approved questions appears there once it has some.',
      schema: { body: FeatureCategorySchema, response: { 204: NoContent } },
      handler: async (request, reply) => {
        moderatorOf(request);
        const { categoryId } = request.body as { categoryId: string | null };
        const category = categoryId === null ? null : find(categoryId);
        repo.featureCategory(db, category?.id ?? null);
        setAudit(request, { targetType: 'category', targetId: category?.id ?? null, details: { featured: category?.shortName ?? null } });
        return reply.code(204).send(null);
      },
    }),
  ];
}
