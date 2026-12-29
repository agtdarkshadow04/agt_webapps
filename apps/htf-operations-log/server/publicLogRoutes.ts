/** The published logs, for everyone. */
import { parseUploadUrl } from '@agt/core/lib/uploads';
import { isUuidV4 } from '@agt/core/lib/validation';
import { decodeCursor, encodeCursor } from '@agt/core/server/cursor';
import { HttpError } from '@agt/core/server/http';
import { binaryResponse } from '@agt/core/server/openapi';
import { route } from '@agt/core/server/route';
import type { RouteDefinition } from '@agt/core/server/route';
import { isIsoDate } from '../src/lib/logFields';
import { processedLogsCsv } from '../src/lib/processedLogsCsv';
import type { AppContext } from './context';
import * as repo from './repository';
import { LogListQuery, LogPageSchema, LogParams, LogSchema } from './schemas';

const PAGE_SIZE = 24;

export function publicLogRoutes(context: AppContext): RouteDefinition[] {
  return [
    route({
      method: 'GET', url: '/api/logs', auth: 'none', writesData: false,
      operationId: 'listLogs', tag: 'operations-logs', summary: 'Lists the published logs, the newest start date first.',
      schema: { querystring: LogListQuery, response: { 200: LogPageSchema } },
      handler: async ({ query }) => {
        const after = decodeCursor(query.cursor);
        if (after && !isIsoDate(after.createdAt)) throw new HttpError(400, 'invalid_request', 'The cursor is invalid.');
        const { items, next, total } = repo.listPublishedLogs(context.db, { limit: query.limit ?? PAGE_SIZE, after });
        return { items, nextCursor: next && encodeCursor(next), total };
      },
    }),

    route({
      method: 'GET', url: '/api/logs/:id', auth: 'none', writesData: false,
      operationId: 'getLog', tag: 'operations-logs', summary: 'Returns a published log.',
      schema: { params: LogParams, response: { 200: LogSchema } },
      handler: async ({ params }) => {
        const log = isUuidV4(params.id) ? repo.getPublishedLog(context.db, params.id.toLowerCase()) : null;
        if (!log) throw new HttpError(404, 'not_found', 'Log not found.');
        return log;
      },
    }),

    route({
      method: 'GET', url: '/api/published-logs.csv', auth: 'none', writesData: false,
      operationId: 'getPublishedLogsCsv', tag: 'operations-logs',
      summary: 'Returns every published log as CSV, in exactly the format of the HTF sheet\'s published ProcessedLogs CSV.',
      schema: { response: { 200: binaryResponse('UTF-8 CSV without a byte order mark: a banner row, the header row, then one row for each log in submission order; CRLF between rows, no final line break.', ['text/csv']) } },
      handler: async (_request, reply) => {
        // Whoever reads the CSV is on another site, so uploaded images need the address of this one.
        const { publicUrl } = context.config;
        const logs = repo.listCsvLogs(context.db).map((log) => ({
          ...log, images: log.images.map((image) => (publicUrl && parseUploadUrl(image.url) ? { ...image, url: `${publicUrl}${image.url}` } : image)),
        }));
        reply.header('Content-Type', 'text/csv; charset=utf-8');
        // A buffer is sent as it is; the response schema only documents it.
        return reply.send(Buffer.from(processedLogsCsv(logs), 'utf8') as unknown as string);
      },
    }),
  ];
}
