/** The published logs, for everyone. */
import { isIsoDate } from '@agt/core/lib/datetime';
import { parseUploadUrl } from '@agt/core/lib/uploads';
import { isUuidV4 } from '@agt/core/lib/validation';
import { ATOM_ENTRIES, atomFeed } from '@agt/core/server/atom';
import { decodeCursor, encodeCursor } from '@agt/core/server/cursor';
import { HttpError } from '@agt/core/server/http';
import { binaryResponse } from '@agt/core/server/openapi';
import { route } from '@agt/core/server/route';
import type { RouteDefinition } from '@agt/core/server/route';
import { EVENT_TYPES, SIGNIFICANCES, STARDATE_OFFSET } from '../src/lib/logFields';
import { checkFilters } from '../src/lib/logSearch';
import type { LogFilters, NamePage } from '../src/lib/logSearch';
import type { Count, TimelineYear } from '../src/lib/logs';
import { logPlaces } from '../src/lib/logView';
import { logHref } from '../src/lib/pages';
import { processedLogsCsv } from '../src/lib/processedLogsCsv';
import { SETTINGS } from './context';
import type { AppContext } from './context';
import * as repo from './repository';
import { LogListQuery, LogNamesSchema, LogPageSchema, LogParams, LogSchema, LogStatsSchema, NameParams, NameRecordSchema, TimelineSchema } from './schemas';

const PAGE_SIZE = 24;
/** The statistics have this many regions and reporting travellers. */
const STATS_TOP = 25;

export function checkedFilters(raw: Partial<LogFilters>): LogFilters {
  const { filters, errors } = checkFilters(raw);
  if (errors.length > 0) throw new HttpError(400, 'validation_failed', errors[0].message, errors);
  return filters;
}

export function publicLogRoutes(context: AppContext): RouteDefinition[] {
  const recordOf = (page: NamePage) => {
    const record = repo.nameRecord(context.db, page);
    if (!record) throw new HttpError(404, 'not_found', 'No published log has this name.');
    return record;
  };

  return [
    route({
      method: 'GET', url: '/api/logs', auth: 'none', writesData: false,
      operationId: 'listLogs', tag: 'operations-logs', summary: 'Lists the published logs that every filter lets through, the newest start date first.',
      schema: { querystring: LogListQuery, response: { 200: LogPageSchema } },
      handler: async ({ query }) => {
        const after = decodeCursor(query.cursor);
        if (after && !isIsoDate(after.createdAt)) throw new HttpError(400, 'invalid_request', 'The cursor is invalid.');
        const { cursor: _cursor, limit = PAGE_SIZE, ...raw } = query;
        const { items, next, total } = repo.listPublishedLogs(context.db, { limit, after, filters: checkedFilters(raw) });
        return { items, nextCursor: next && encodeCursor(next), total };
      },
    }),

    route({
      method: 'GET', url: '/api/logs/facets', auth: 'none', writesData: false,
      operationId: 'getLogFacets', tag: 'operations-logs', summary: 'Lists the regions, systems, travellers and civilizations of the published logs.',
      schema: { response: { 200: LogNamesSchema } },
      handler: async () => repo.logNames(context.db),
    }),

    route({
      method: 'GET', url: '/api/logs/timeline', auth: 'none', writesData: false,
      operationId: 'getLogTimeline', tag: 'operations-logs', summary: 'Lists every published log by the year of its start date, the newest first.',
      schema: { response: { 200: TimelineSchema } },
      handler: async () => {
        const years: TimelineYear[] = [];
        for (const log of repo.listTimeline(context.db)) {
          const year = Number(log.startDate.slice(0, 4));
          if (years.at(-1)?.year !== year) years.push({ year, stardateYear: year + STARDATE_OFFSET, logs: [] });
          years.at(-1)!.logs.push(log);
        }
        return { years };
      },
    }),

    route({
      method: 'GET', url: '/api/logs/stats', auth: 'none', writesData: false,
      operationId: 'getLogStats', tag: 'operations-logs', summary: 'Counts the published logs by year, significance, event type, region and reporting traveller.',
      schema: { response: { 200: LogStatsSchema } },
      handler: async () => {
        const stats = repo.logStats(context.db, STATS_TOP);
        // Every value of a list in its order, also one without logs.
        const complete = (values: readonly string[], counts: Count[]) =>
          values.map((key) => ({ key, count: counts.find((row) => row.key === key)?.count ?? 0 }));
        return { ...stats, significances: complete(SIGNIFICANCES, stats.significances), eventTypes: complete(EVENT_TYPES, stats.eventTypes) };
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
      method: 'GET', url: '/api/travellers/:name', auth: 'none', writesData: false,
      operationId: 'getTraveller', tag: 'operations-logs', summary: 'Returns a traveller\'s record: the published logs they reported or are mentioned in, and their dates.',
      schema: { params: NameParams, response: { 200: NameRecordSchema } },
      handler: async ({ params }) => recordOf({ kind: 'traveller', name: params.name }),
    }),

    route({
      method: 'GET', url: '/api/civilizations/:name', auth: 'none', writesData: false,
      operationId: 'getCivilization', tag: 'operations-logs', summary: 'Returns a civilization\'s record: the published logs that mention it, and their dates.',
      schema: { params: NameParams, response: { 200: NameRecordSchema } },
      handler: async ({ params }) => recordOf({ kind: 'civilization', name: params.name }),
    }),

    route({
      method: 'GET', url: '/api/published-logs.atom', auth: 'none', writesData: false,
      operationId: 'getPublishedLogsAtom', tag: 'operations-logs',
      summary: `Returns an Atom feed of the ${ATOM_ENTRIES} most recently published logs, linked on site.publicUrl (404 while it is not set).`,
      schema: { response: { 200: binaryResponse('An Atom 1.0 feed (RFC 4287) in UTF-8.', ['application/atom+xml']) } },
      handler: async (_request, reply) => {
        const { publicUrl } = context.config;
        if (!publicUrl) throw new HttpError(404, 'not_found', 'The Atom feed needs site.publicUrl in config.yaml.');
        const title = SETTINGS.setting(context, 'site.title');
        const xml = atomFeed({
          title, generator: 'HTF Operations Log', publicUrl, path: '/api/published-logs.atom',
          entries: repo.recentlyPublishedLogs(context.db, ATOM_ENTRIES).map((log) => ({
            id: log.id, title: log.title, href: logHref(log.id), publishedAt: log.publishedAt, updatedAt: log.updatedAt,
            author: log.reportingTraveller || title, categories: [log.eventType, log.significance],
            content: `${[[log.startDate, log.endDate].filter(Boolean).join(' – '), logPlaces(log).join(' › ')].filter(Boolean).join(' · ')}\n\n${log.body}`,
          })),
        });
        reply.header('Content-Type', 'application/atom+xml; charset=utf-8');
        // A buffer is sent as it is; the response schema only documents it.
        return reply.send(Buffer.from(xml, 'utf8') as unknown as string);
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
