/** The dashboard's National holidays and Change log tabs. What is not published is only there. */
import { setAudit } from '@agt/core/server/audit';
import type { FieldError } from '@agt/core/lib/errors';
import { isUuidV4 } from '@agt/core/lib/validation';
import { HttpError } from '@agt/core/server/http';
import { route } from '@agt/core/server/route';
import type { RouteDefinition } from '@agt/core/server/route';
import { NoContent } from '@agt/core/server/schemas';
import { checkChange, checkHoliday } from '../src/lib/listInput';
import type { AppContext } from './context';
import { CHANGES, HOLIDAYS } from './repository/lists';
import type { ContentList } from './repository/lists';
import {
  AdminChangeListSchema, AdminChangeResultSchema, AdminHolidayListSchema, AdminHolidayResultSchema, ChangeInputSchema, ChangeReplaceSchema, EventParams, EventVersionQuery,
  HolidayInputSchema, HolidayReplaceSchema,
} from './schemas';

const conflict = () => new HttpError(409, 'conflict', 'It has changed meanwhile. Load it again.');

export function adminListRoutes(context: AppContext): RouteDefinition[] {
  function accepted<Content>({ content, errors }: { content: Content; errors: FieldError[] }): Content {
    if (errors.length > 0) throw new HttpError(400, 'validation_failed', 'It is not complete or has mistakes.', errors);
    return content;
  }

  /** The row at this version. */
  function find<Item extends { id: string; version: number }>(list: ContentList<Item, never>, id: string, version: number): Item {
    const item = isUuidV4(id) ? list.get(context.db, id.toLowerCase()) : null;
    if (!item) throw new HttpError(404, 'not_found', 'It does not exist.');
    if (item.version !== version) throw conflict();
    return item;
  }

  function replace<Item extends { id: string; version: number }, Content extends object>(list: ContentList<Item, Content>, before: Item, content: Content) {
    if (!list.update(context.db, before.id, before.version, content)) throw conflict();
    const changed = Object.entries(content).filter(([field, value]) => before[field as keyof Item] !== value).map(([field]) => field);
    return { after: list.get(context.db, before.id)!, changed };
  }

  function remove(list: ContentList<{ id: string; version: number }, never>, id: string, version: number): void {
    if (!list.remove(context.db, id, version)) throw conflict();
  }

  return [
    route({
      method: 'GET', url: '/api/admin/holidays', auth: 'admin', writesData: false,
      operationId: 'listAdminHolidays', tag: 'events', summary: 'Lists every national holiday through the year, published or not.',
      schema: { response: { 200: AdminHolidayListSchema } },
      handler: async () => ({ items: HOLIDAYS.all(context.db), nextCursor: null }),
    }),
    route({
      method: 'POST', url: '/api/admin/holidays', auth: 'admin', writesData: true,
      operationId: 'createHoliday', tag: 'events', summary: 'Adds a national holiday.',
      schema: { body: HolidayInputSchema, response: { 201: AdminHolidayResultSchema } },
      handler: async (request, reply) => {
        const holiday = HOLIDAYS.insert(context.db, accepted(checkHoliday(request.body)));
        setAudit(request, { targetType: 'holiday', targetId: holiday.id, details: { name: holiday.name, published: holiday.published } });
        return reply.status(201).send({ holiday, notices: [] });
      },
    }),
    route({
      method: 'PUT', url: '/api/admin/holidays/:id', auth: 'admin', writesData: true,
      operationId: 'replaceHoliday', tag: 'events', summary: 'Replaces a national holiday.',
      schema: { params: EventParams, body: HolidayReplaceSchema, response: { 200: AdminHolidayResultSchema } },
      handler: async (request) => {
        const { version, ...raw } = request.body;
        const before = find(HOLIDAYS, request.params.id, version);
        const { after, changed } = replace(HOLIDAYS, before, accepted(checkHoliday(raw)));
        setAudit(request, { targetType: 'holiday', targetId: after.id, details: { name: after.name, changed } });
        return { holiday: after, notices: [] };
      },
    }),
    route({
      method: 'DELETE', url: '/api/admin/holidays/:id', auth: 'admin', writesData: true,
      operationId: 'deleteHoliday', tag: 'events', summary: 'Deletes a national holiday.',
      schema: { params: EventParams, querystring: EventVersionQuery, response: { 204: NoContent } },
      handler: async (request, reply) => {
        const holiday = find(HOLIDAYS, request.params.id, request.query.version);
        remove(HOLIDAYS, holiday.id, holiday.version);
        setAudit(request, { targetType: 'holiday', targetId: holiday.id, details: { name: holiday.name } });
        return reply.status(204).send(null);
      },
    }),

    route({
      method: 'GET', url: '/api/admin/changelog', auth: 'admin', writesData: false,
      operationId: 'listAdminChanges', tag: 'events', summary: 'Lists every entry of the calendar\'s change log, published or not, the newest first.',
      schema: { response: { 200: AdminChangeListSchema } },
      handler: async () => ({ items: CHANGES.all(context.db), nextCursor: null }),
    }),
    route({
      method: 'POST', url: '/api/admin/changelog', auth: 'admin', writesData: true,
      operationId: 'createChange', tag: 'events', summary: 'Adds an entry to the change log.',
      schema: { body: ChangeInputSchema, response: { 201: AdminChangeResultSchema } },
      handler: async (request, reply) => {
        const entry = CHANGES.insert(context.db, accepted(checkChange(request.body)));
        setAudit(request, { targetType: 'changelog', targetId: entry.id, details: { date: entry.date, published: entry.published } });
        return reply.status(201).send({ entry, notices: [] });
      },
    }),
    route({
      method: 'PUT', url: '/api/admin/changelog/:id', auth: 'admin', writesData: true,
      operationId: 'replaceChange', tag: 'events', summary: 'Replaces an entry of the change log.',
      schema: { params: EventParams, body: ChangeReplaceSchema, response: { 200: AdminChangeResultSchema } },
      handler: async (request) => {
        const { version, ...raw } = request.body;
        const before = find(CHANGES, request.params.id, version);
        const { after, changed } = replace(CHANGES, before, accepted(checkChange(raw)));
        setAudit(request, { targetType: 'changelog', targetId: after.id, details: { date: after.date, changed } });
        return { entry: after, notices: [] };
      },
    }),
    route({
      method: 'DELETE', url: '/api/admin/changelog/:id', auth: 'admin', writesData: true,
      operationId: 'deleteChange', tag: 'events', summary: 'Deletes an entry of the change log.',
      schema: { params: EventParams, querystring: EventVersionQuery, response: { 204: NoContent } },
      handler: async (request, reply) => {
        const entry = find(CHANGES, request.params.id, request.query.version);
        remove(CHANGES, entry.id, entry.version);
        setAudit(request, { targetType: 'changelog', targetId: entry.id, details: { date: entry.date } });
        return reply.status(204).send(null);
      },
    }),
  ];
}
