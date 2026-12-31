/** The dashboard's Events tab: the Admin writes events and decides on every one, without a member account. */
import { decodeCursor, encodeCursor } from '@agt/core/server/cursor';
import { getUpload } from '@agt/core/server/repository/uploads';
import { HttpError } from '@agt/core/server/http';
import { route } from '@agt/core/server/route';
import type { RouteDefinition } from '@agt/core/server/route';
import { NoContent } from '@agt/core/server/schemas';
import { changedEventFields } from '../src/lib/eventInput';
import { adminEventActions } from '../src/lib/eventRules';
import type { AdminEvent, EventAction, EventContent } from '../src/lib/events';
import type { AppContext } from './context';
import { eventNotFound, knownEventId } from './eventRoutes';
import { STATUS_AFTER, auditEvent, checkedEvent, eventConflict } from './eventWrites';
import * as repo from './repository/submissions';
import {
  AdminEventListQuery, AdminEventPageSchema, AdminEventResultSchema, AdminEventSchema, EventContentSchema, EventParams, EventReplaceSchema, EventVersionQuery, EventVersionSchema,
} from './schemas';

const PAGE_SIZE = 24;

const DECISIONS = {
  publish: { operationId: 'adminPublishEvent', summary: 'Publishes an event that is not on the calendar, also one that was rejected or taken off it.' },
  reject: { operationId: 'adminRejectEvent', summary: 'Rejects an event that waits for review.' },
  unpublish: { operationId: 'adminUnpublishEvent', summary: 'Takes a published event off the calendar.' },
} as const;

export function adminEventRoutes(context: AppContext): RouteDefinition[] {
  function find(id: string): repo.EventRecord {
    const known = knownEventId(id);
    const event = known ? repo.getEventRecord(context.db, known) : null;
    if (!event) throw eventNotFound();
    return event;
  }

  /** The event at this version, if this can be done with it. */
  function findFor(action: EventAction, id: string, version: number): repo.EventRecord {
    const event = find(id);
    if (event.version !== version) throw eventConflict();
    if (!adminEventActions(event).includes(action)) throw new HttpError(409, 'conflict', 'This cannot be done with an event in this status.');
    return event;
  }

  function shown(id: string): AdminEvent {
    const event = find(id);
    return { ...event, agtUsername: repo.agtUsernameOf(context.db, event.id), actions: adminEventActions(event) };
  }

  const checked = (raw: EventContent, before: EventContent | null) =>
    checkedEvent(context, raw, before, (ids) => new Set(ids.filter((id) => getUpload(context.db, id)?.uploaderType === 'admin')));

  return [
    route({
      method: 'GET', url: '/api/admin/events', auth: 'admin', writesData: false,
      operationId: 'listAdminEvents', tag: 'submissions', summary: 'Lists every event, those in a status or those that a search finds, the last submitted first, with the number of events in each status.',
      schema: { querystring: AdminEventListQuery, response: { 200: AdminEventPageSchema } },
      handler: async ({ query: { status = null, q = '', cursor, limit = PAGE_SIZE } }) => {
        const { items, next } = repo.listAdminEvents(context.db, { status, search: q.trim(), limit, after: decodeCursor(cursor) });
        return { items, nextCursor: next && encodeCursor(next), counts: repo.countEvents(context.db) };
      },
    }),

    route({
      method: 'POST', url: '/api/admin/events', auth: 'admin', writesData: true,
      operationId: 'createAdminEvent', tag: 'submissions', summary: 'Creates an event. It is not on the calendar until it is published.',
      schema: { body: EventContentSchema, response: { 201: AdminEventResultSchema } },
      handler: async (request, reply) => {
        const event = checked(request.body, null);
        const id = repo.insertEvent(context.db, event, 'admin');
        auditEvent(request, { id, name: event.name }, { cover: event.coverImageId !== null });
        return reply.status(201).send({ event: shown(id), notices: [] });
      },
    }),

    route({
      method: 'GET', url: '/api/admin/events/:id', auth: 'admin', writesData: false,
      operationId: 'getAdminEvent', tag: 'submissions', summary: 'Returns any event, with who submitted it and what the Admin can do with it.',
      schema: { params: EventParams, response: { 200: AdminEventSchema } },
      handler: async (request) => shown(request.params.id),
    }),

    route({
      method: 'PUT', url: '/api/admin/events/:id', auth: 'admin', writesData: true,
      operationId: 'replaceAdminEvent', tag: 'submissions', summary: 'Replaces what an event says. Its status stays.',
      schema: { params: EventParams, body: EventReplaceSchema, response: { 200: AdminEventResultSchema } },
      handler: async (request) => {
        const { version, ...raw } = request.body;
        const before = findFor('edit', request.params.id, version);
        const event = checked(raw, before);
        if (!repo.updateEvent(context.db, before.id, version, event)) throw eventConflict();
        auditEvent(request, { id: before.id, name: event.name }, { changed: changedEventFields(before, event) });
        return { event: shown(before.id), notices: [] };
      },
    }),

    route({
      method: 'DELETE', url: '/api/admin/events/:id', auth: 'admin', writesData: true,
      operationId: 'deleteAdminEvent', tag: 'submissions', summary: 'Deletes an event for good.',
      schema: { params: EventParams, querystring: EventVersionQuery, response: { 204: NoContent } },
      handler: async (request, reply) => {
        const { version } = request.query;
        const event = findFor('delete', request.params.id, version);
        if (!repo.deleteEvent(context.db, event.id, version)) throw eventConflict();
        auditEvent(request, event, { status: event.status });
        return reply.status(204).send(null);
      },
    }),

    ...(Object.keys(DECISIONS) as (keyof typeof DECISIONS)[]).map((step) => route({
      method: 'POST', url: `/api/admin/events/:id/${step}`, auth: 'admin', writesData: true, ...DECISIONS[step], tag: 'submissions',
      schema: { params: EventParams, body: EventVersionSchema, response: { 200: AdminEventResultSchema } },
      handler: async (request) => {
        const event = findFor(step, request.params.id, request.body.version);
        if (!repo.setEventStatus(context.db, event.id, event.version, STATUS_AFTER[step])) throw eventConflict();
        auditEvent(request, event, { from: event.status, to: STATUS_AFTER[step] });
        return { event: shown(event.id), notices: [] };
      },
    })),
  ];
}
