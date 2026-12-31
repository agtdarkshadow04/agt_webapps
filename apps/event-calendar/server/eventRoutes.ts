/** Reading what the calendar has published: events, holidays and its change log. */
import { isUuidV4 } from '@agt/core/lib/validation';
import { HttpError } from '@agt/core/server/http';
import { route } from '@agt/core/server/route';
import type { RouteDefinition } from '@agt/core/server/route';
import { isLegacyEventId } from '../src/lib/events';
import type { AppContext } from './context';
import * as repo from './repository';
import { ChangeListSchema, EventListSchema, EventParams, EventSchema, HolidayListSchema } from './schemas';

/** How the database has an ID, or the four hexadecimal digits of an old link; null for anything else. */
export function knownEventId(id: string): string | null {
  if (isUuidV4(id)) return id.toLowerCase();
  return isLegacyEventId(id) ? id.toUpperCase() : null;
}

export const eventNotFound = () => new HttpError(404, 'not_found', 'Event not found.');

export function eventRoutes(context: AppContext): RouteDefinition[] {
  return [
    route({
      method: 'GET', url: '/api/events', auth: 'none', writesData: false,
      operationId: 'listEvents', tag: 'events', summary: 'Lists every published event, the first to start first, without its description, links and cover.',
      schema: { response: { 200: EventListSchema } },
      // Always `context.db`, never a copy of it: a restore puts another database there.
      handler: async () => ({ items: repo.listPublishedEvents(context.db), nextCursor: null }),
    }),

    route({
      method: 'GET', url: '/api/events/:id', auth: 'none', writesData: false,
      operationId: 'getEvent', tag: 'events', summary: 'Returns a published event by its ID, or by the four hexadecimal digits of an old link.',
      schema: { params: EventParams, response: { 200: EventSchema } },
      handler: async ({ params: { id } }) => {
        const known = knownEventId(id);
        const event = known ? repo.getPublishedEvent(context.db, known) : null;
        if (!event) throw eventNotFound();
        return event;
      },
    }),

    route({
      method: 'GET', url: '/api/holidays', auth: 'none', writesData: false,
      operationId: 'listHolidays', tag: 'events', summary: 'Lists the published national holidays through the year.',
      schema: { response: { 200: HolidayListSchema } },
      handler: async () => ({ items: repo.listPublishedHolidays(context.db), nextCursor: null }),
    }),

    route({
      method: 'GET', url: '/api/changelog', auth: 'none', writesData: false,
      operationId: 'listChanges', tag: 'events', summary: 'Lists the published entries of the calendar\'s change log, the newest first.',
      schema: { response: { 200: ChangeListSchema } },
      handler: async () => ({ items: repo.listPublishedChanges(context.db), nextCursor: null }),
    }),
  ];
}
