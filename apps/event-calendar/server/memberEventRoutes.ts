/** Members' events: submitting, their own list, and the review by Moderators. `src/lib/eventRules.ts` says who may do what. */
import type { FastifyRequest } from 'fastify';
import { decodeCursor, encodeCursor } from '@agt/core/server/cursor';
import { HttpError } from '@agt/core/server/http';
import { uploadsOwnedBy } from '@agt/core/server/repository/uploads';
import { route } from '@agt/core/server/route';
import type { RouteDefinition } from '@agt/core/server/route';
import { NoContent } from '@agt/core/server/schemas';
import { roleAtLeast } from '../src/lib/api';
import { changedEventFields } from '../src/lib/eventInput';
import { canSeeEvent, eventActions, isInvolved } from '../src/lib/eventRules';
import type { EventAction, EventContent, ManagedEvent } from '../src/lib/events';
import type { AppContext } from './context';
import { eventNotFound, knownEventId } from './eventRoutes';
import { STATUS_AFTER, auditEvent, checkedEvent, eventConflict } from './eventWrites';
import * as repo from './repository/submissions';
import {
  EventContentSchema, EventCountsSchema, EventListQuery, EventParams, EventReplaceSchema, EventResultSchema, EventVersionQuery, EventVersionSchema, ManagedEventPageSchema, ManagedEventSchema,
} from './schemas';
import { requireOpenSubmissions, submissionLimit } from './submissionRoutes';

const PAGE_SIZE = 24;

/** A Moderator's decisions. */
const DECISIONS = {
  publish: { operationId: 'publishEvent', summary: 'Publishes an event that waits for review (Moderators).' },
  reject: { operationId: 'rejectEvent', summary: 'Rejects an event that waits for review (Moderators).' },
  unpublish: { operationId: 'unpublishEvent', summary: 'Takes a published event off the calendar (Moderators).' },
} as const;

export function memberEventRoutes(context: AppContext): RouteDefinition[] {
  /** What the member may not see does not exist for them. */
  function find({ member }: FastifyRequest, id: string): repo.EventRecord {
    const known = knownEventId(id);
    const event = known ? repo.getEventRecord(context.db, known) : null;
    if (!event || !canSeeEvent(member!, event)) throw eventNotFound();
    return event;
  }

  /** The event at this version, if the member may do this with it. */
  function findFor(action: EventAction, request: FastifyRequest, id: string, version: number): repo.EventRecord {
    const event = find(request, id);
    if (event.version !== version) throw eventConflict();
    if (!eventActions(request.member!, event).includes(action)) throw new HttpError(403, 'forbidden', 'You may not do this with this event.');
    return event;
  }

  function managed(request: FastifyRequest, id: string): ManagedEvent {
    const event = find(request, id);
    const member = request.member!;
    return { ...event, submittedBy: isInvolved(member, event) ? event.submittedBy : null, actions: eventActions(member, event) };
  }

  function requireModerator({ member }: FastifyRequest): void {
    if (!roleAtLeast(member!.role, 'Moderator')) throw new HttpError(403, 'forbidden', 'Only Moderators review events.');
  }

  const checked = (request: FastifyRequest, raw: EventContent, before: EventContent | null) =>
    checkedEvent(context, raw, before, (ids) => uploadsOwnedBy(context.db, ids, request.member!.id));

  const list = (submittedBy: string | null, { cursor, limit = PAGE_SIZE }: { cursor?: string; limit?: number }) => {
    const { items, next } = repo.listManagedEvents(context.db, { submittedBy, limit, after: decodeCursor(cursor) });
    return { items, nextCursor: next && encodeCursor(next) };
  };

  return [
    route({
      method: 'GET', url: '/api/member/events', auth: 'member', writesData: false,
      operationId: 'listOwnEvents', tag: 'submissions', summary: 'Lists the events that the caller has submitted, the newest first.',
      schema: { querystring: EventListQuery, response: { 200: ManagedEventPageSchema } },
      handler: async (request) => list(request.member!.id, request.query),
    }),

    route({
      method: 'GET', url: '/api/member/events/pending', auth: 'member', writesData: false,
      operationId: 'listPendingEvents', tag: 'submissions', summary: 'Lists the events that wait for review, the newest first (Moderators).',
      schema: { querystring: EventListQuery, response: { 200: ManagedEventPageSchema } },
      handler: async (request) => {
        requireModerator(request);
        return list(null, request.query);
      },
    }),

    route({
      method: 'GET', url: '/api/member/events/counts', auth: 'member', writesData: false,
      operationId: 'getEventCounts', tag: 'submissions', summary: 'Counts the events that wait for review (Moderators).',
      schema: { response: { 200: EventCountsSchema } },
      handler: async (request) => {
        requireModerator(request);
        return { pending: repo.countEvents(context.db).pending };
      },
    }),

    route({
      method: 'POST', url: '/api/member/events', auth: 'member', writesData: true, rateLimit: { limit: submissionLimit(context), perMember: true },
      operationId: 'submitMemberEvent', tag: 'submissions', summary: 'Submits an event for review as the caller, without a captcha.',
      schema: { body: EventContentSchema, response: { 201: EventResultSchema } },
      handler: async (request, reply) => {
        requireOpenSubmissions(context);
        const event = checked(request, request.body, null);
        const id = repo.insertEvent(context.db, event, { memberId: request.member!.id });
        auditEvent(request, { id, name: event.name }, { cover: event.coverImageId !== null });
        return reply.status(201).send({ event: managed(request, id), notices: [] });
      },
    }),

    route({
      method: 'GET', url: '/api/member/events/:id', auth: 'member', writesData: false,
      operationId: 'getManagedEvent', tag: 'submissions', summary: 'Returns a published event, one of the caller\'s own, or to a Moderator any, with what the caller may do with it.',
      schema: { params: EventParams, response: { 200: ManagedEventSchema } },
      handler: async (request) => managed(request, request.params.id),
    }),

    route({
      method: 'PUT', url: '/api/member/events/:id', auth: 'member', writesData: true,
      operationId: 'replaceEvent', tag: 'submissions', summary: 'Replaces what an event says while it waits for review: the caller\'s own, and for a Moderator any.',
      schema: { params: EventParams, body: EventReplaceSchema, response: { 200: EventResultSchema } },
      handler: async (request) => {
        const { version, ...raw } = request.body;
        const before = findFor('edit', request, request.params.id, version);
        const event = checked(request, raw, before);
        if (!repo.updateEvent(context.db, before.id, version, event)) throw eventConflict();
        auditEvent(request, { id: before.id, name: event.name }, { changed: changedEventFields(before, event) });
        return { event: managed(request, before.id), notices: [] };
      },
    }),

    route({
      method: 'DELETE', url: '/api/member/events/:id', auth: 'member', writesData: true,
      operationId: 'withdrawEvent', tag: 'submissions', summary: 'Deletes one of the caller\'s own events while it waits for review.',
      schema: { params: EventParams, querystring: EventVersionQuery, response: { 204: NoContent } },
      handler: async (request, reply) => {
        const { version } = request.query;
        const event = findFor('withdraw', request, request.params.id, version);
        if (!repo.deleteEvent(context.db, event.id, version)) throw eventConflict();
        auditEvent(request, event);
        return reply.status(204).send(null);
      },
    }),

    ...(Object.keys(DECISIONS) as (keyof typeof DECISIONS)[]).map((step) => {
      const status = STATUS_AFTER[step];
      return route({
        method: 'POST', url: `/api/member/events/:id/${step}`, auth: 'member', writesData: true, ...DECISIONS[step], tag: 'submissions',
        schema: { params: EventParams, body: EventVersionSchema, response: { 200: EventResultSchema } },
        handler: async (request) => {
          const { version } = request.body;
          const event = findFor(step, request, request.params.id, version);
          if (!repo.setEventStatus(context.db, event.id, version, status)) throw eventConflict();
          auditEvent(request, event, { from: event.status, to: status });
          return { event: managed(request, event.id), notices: [] };
        },
      });
    }),
  ];
}
