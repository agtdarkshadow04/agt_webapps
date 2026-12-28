/** The list of tags: whoever may read articles sees it, and Moderators change it. */
import type { FastifyRequest } from 'fastify';
import { coreFieldError } from '@agt/core/lib/errors';
import { isUuidV4 } from '@agt/core/lib/validation';
import { setAudit } from '@agt/core/server/audit';
import { HttpError } from '@agt/core/server/http';
import { route } from '@agt/core/server/route';
import type { RouteDefinition } from '@agt/core/server/route';
import { NoContent } from '@agt/core/server/schemas';
import { tagErrors } from '../src/lib/tags';
import type { Tag, TagInput } from '../src/lib/tags';
import { moderator, readerLevel } from './access';
import type { AppContext } from './context';
import * as repo from './repository';
import { IdParams, SavedTagSchema, TagInputSchema, TagListSchema } from './schemas';

export function tagRoutes(context: AppContext): RouteDefinition[] {
  const found = (id: string): Tag => {
    const tag = isUuidV4(id) ? repo.getTag(context.db, id) : null;
    if (!tag) throw new HttpError(404, 'not_found', 'Tag not found.');
    return tag;
  };

  /** The tag as it is stored, or what is wrong with it. `id` is that of the tag it replaces. */
  function checked(raw: TagInput, id: string | null): TagInput {
    const input = { name: raw.name.trim(), color: raw.color.toLowerCase() };
    const errors = tagErrors(input);
    if (errors.length === 0 && repo.isTagNameTaken(context.db, input.name, id)) errors.push(coreFieldError('name', 'duplicate', 'The name'));
    if (errors.length > 0) throw new HttpError(400, 'validation_failed', errors[0].message, errors);
    return input;
  }

  const audited = (request: FastifyRequest, { id, name }: Tag, details: Record<string, unknown> = {}) =>
    setAudit(request, { targetType: 'tag', targetId: id, details: { name, ...details } });

  return [
    route({
      method: 'GET', url: '/api/tags', auth: 'viewer', writesData: false,
      operationId: 'listTags', tag: 'tags', summary: 'Lists every tag by name.',
      schema: { response: { 200: TagListSchema } },
      handler: async (request) => {
        readerLevel(context, request);
        return { items: repo.listTags(context.db) };
      },
    }),

    route({
      method: 'POST', url: '/api/member/tags', auth: 'member', writesData: true,
      operationId: 'createTag', tag: 'tags', summary: 'Creates a tag (Moderators).',
      schema: { body: TagInputSchema, response: { 201: SavedTagSchema } },
      handler: async (request, reply) => {
        moderator(request);
        const tag = repo.insertTag(context.db, checked(request.body, null));
        audited(request, tag);
        return reply.code(201).send({ tag, notices: [] });
      },
    }),

    route({
      method: 'PUT', url: '/api/member/tags/:id', auth: 'member', writesData: true,
      operationId: 'replaceTag', tag: 'tags', summary: 'Changes a tag\'s name and color, on every article that has it (Moderators).',
      schema: { params: IdParams, body: TagInputSchema, response: { 200: SavedTagSchema } },
      handler: async (request) => {
        moderator(request);
        const before = found(request.params.id);
        audited(request, before);
        const tag = repo.updateTag(context.db, { id: before.id, ...checked(request.body, before.id) });
        audited(request, tag, { fields: (['name', 'color'] as const).filter((field) => before[field] !== tag[field]) });
        return { tag, notices: [] };
      },
    }),

    route({
      method: 'DELETE', url: '/api/member/tags/:id', auth: 'member', writesData: true,
      operationId: 'deleteTag', tag: 'tags', summary: 'Deletes a tag and takes it off every article (Moderators).',
      schema: { params: IdParams, response: { 204: NoContent } },
      handler: async (request, reply) => {
        moderator(request);
        const tag = found(request.params.id);
        audited(request, tag);
        repo.deleteTag(context.db, tag.id);
        return reply.code(204).send(null);
      },
    }),
  ];
}
