/** The dashboard's Operations logs tab: the Admin reviews like an Archivist, without a member account, but never edits. */
import { decodeCursor, encodeCursor } from '@agt/core/server/cursor';
import { getAdmin } from '@agt/core/server/repository/admin';
import { route } from '@agt/core/server/route';
import type { RouteDefinition } from '@agt/core/server/route';
import { NoContent } from '@agt/core/server/schemas';
import type { AppContext } from './context';
import { LOG_STEPS, logWorkflow } from './logWorkflow';
import { PAGE_SIZE, STEP_BODIES, audited, takeStep } from './memberLogRoutes';
import { checkedFilters } from './publicLogRoutes';
import * as repo from './repository/writing';
import { AdminLogListQuery, AdminLogPageSchema, LogParams, LogStepResultSchema, LogVersionQuery, ManagedLogSchema } from './schemas';

const OPERATIONS = {
  publish: { operationId: 'adminPublishLog', summary: 'Publishes a submitted or unpublished log.' },
  'request-changes': { operationId: 'adminRequestLogChanges', summary: 'Sends a submitted log back to its author with a note.' },
  reject: { operationId: 'adminRejectLog', summary: 'Rejects a log, with an optional note.' },
  unpublish: { operationId: 'adminUnpublishLog', summary: 'Takes a published log out of the archive and the CSV, with an optional note.' },
} as const satisfies Partial<Record<keyof typeof LOG_STEPS, { operationId: string; summary: string }>>;

export function adminLogRoutes(context: AppContext): RouteDefinition[] {
  const logs = () => logWorkflow(context, { viewer: { kind: 'admin' }, name: getAdmin(context.db)?.username ?? 'admin' });

  return [
    route({
      method: 'GET', url: '/api/admin/operations-logs', auth: 'admin', writesData: false,
      operationId: 'listAdminLogs', tag: 'writing', summary: 'Lists every log but drafts, or those in a status, with the number of logs in each.',
      schema: { querystring: AdminLogListQuery, response: { 200: AdminLogPageSchema } },
      handler: async (request) => {
        const { cursor, limit = PAGE_SIZE, ...raw } = request.query;
        const { items, next, total } = repo.listManagedLogs(context.db, {
          viewer: { kind: 'admin' }, filters: checkedFilters(raw), limit, after: decodeCursor(cursor),
        });
        return { items, nextCursor: next && encodeCursor(next), total, counts: repo.logStatusCounts(context.db) };
      },
    }),

    route({
      method: 'GET', url: '/api/admin/operations-logs/:id', auth: 'admin', writesData: false,
      operationId: 'getAdminLog', tag: 'writing', summary: 'Returns a log that is no draft, with its history, its proposed change and what the Admin may do.',
      schema: { params: LogParams, response: { 200: ManagedLogSchema } },
      handler: async (request) => logs().get(request.params.id),
    }),

    route({
      method: 'DELETE', url: '/api/admin/operations-logs/:id', auth: 'admin', writesData: true,
      operationId: 'adminDeleteLog', tag: 'writing', summary: 'Deletes a log that is no draft for good.',
      schema: { params: LogParams, querystring: LogVersionQuery, response: { 204: NoContent } },
      handler: async (request, reply) => {
        audited(request, logs().remove(request.params.id, request.query.version));
        return reply.status(204).send(null);
      },
    }),

    ...(Object.keys(OPERATIONS) as (keyof typeof OPERATIONS)[]).map((step) => route({
      method: 'POST', url: `/api/admin/operations-logs/:id/${step}`, auth: 'admin', writesData: true,
      ...OPERATIONS[step], tag: 'writing',
      schema: { params: LogParams, body: STEP_BODIES[step], response: { 200: LogStepResultSchema } },
      handler: async (request) => takeStep(request, logs(), step),
    })),
  ];
}
