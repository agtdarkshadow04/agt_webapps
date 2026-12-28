/**
 * Admin routes for the server log and the audit log (AGT web app spec LOG-18,
 * LOG-22). The authentication hook checks the session and the CSRF header.
 * There is deliberately no route that changes or deletes audit entries.
 */
import type { FastifyInstance, FastifyReply } from 'fastify';
import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import { Type } from '@sinclair/typebox';
import type { TSchema } from '@sinclair/typebox';
import type { Readable } from 'node:stream';
import { setAudit } from './audit';
import type { CoreContext } from './context';
import { HttpError } from './http';
import { AUDIT_LOG_COLUMNS, SERVER_LOG_COLUMNS, decodeCursor, exportFileName, exportStream } from './logs';
import type { AuditLogFilters, ServerLogFilters } from './logs';
import { SECURITY, binaryResponse } from './openapi';
import { NoContent, Nullable, Timestamp, Uuid } from './schemas';

const Details = Type.Record(Type.String(), Type.Unknown(), { description: 'JSON summary; never secrets or bulk content.' });
const LogLevelSchema = Type.Union([Type.Literal('info'), Type.Literal('warn'), Type.Literal('error'), Type.Literal('fatal')]);
const OutcomeSchema = Type.Union([
  Type.Literal('success'), Type.Literal('denied'), Type.Literal('rate_limited'), Type.Literal('failure'),
]);
const ActorTypeSchema = Type.Union([Type.Literal('admin'), Type.Literal('member'), Type.Literal('anonymous')]);
const FilterText = Type.String({ minLength: 1, maxLength: 200 });
const TimeFilter = Type.String({ minLength: 1, maxLength: 40, description: 'ISO 8601 UTC timestamp.' });
const ExportFormat = Type.Union([Type.Literal('jsonl'), Type.Literal('csv')], { default: 'jsonl' });
const paging = {
  limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 200, default: 50 })),
  cursor: Type.Optional(Type.String({ minLength: 1, maxLength: 64, description: 'Opaque cursor from nextCursor.' })),
};

const ServerLogEntrySchema = Type.Object({
  id: Uuid,
  at: Timestamp,
  level: LogLevelSchema,
  source: Type.String({ description: 'Subsystem: startup, shutdown, config, migrations, retention, backup, http or server.' }),
  message: Type.String(),
  requestId: Nullable(Type.String({ description: 'Request ID shared with the audit entry of the same request.' })),
  details: Details,
}, { additionalProperties: false });

const AuditEntrySchema = Type.Object({
  id: Uuid,
  at: Timestamp,
  lastAt: Timestamp,
  count: Type.Integer({ description: 'Number of identical events; failed attempts within 60 seconds are coalesced.' }),
  actorType: ActorTypeSchema,
  actor: Nullable(Type.String({ description: 'Username of the Admin or the member; null for anyone else.' })),
  ipHash: Nullable(Type.String({ description: 'Pseudonymous client address (HMAC); never the raw IP.' })),
  client: Type.Union([Type.Literal('web'), Type.Literal('api')]),
  action: Type.String({ description: 'The operationId of the route.' }),
  method: Type.String(),
  route: Type.String({ description: 'Route pattern, without the query string.' }),
  targetType: Nullable(Type.String()),
  targetId: Nullable(Type.String()),
  outcome: OutcomeSchema,
  statusCode: Type.Integer(),
  requestId: Nullable(Type.String()),
  details: Details,
}, { additionalProperties: false });

const serverLogFilters = {
  level: Type.Optional(LogLevelSchema),
  source: Type.Optional(Type.String({ minLength: 1, maxLength: 64 })),
  from: Type.Optional(TimeFilter),
  to: Type.Optional(TimeFilter),
  q: Type.Optional(FilterText),
};

const auditLogFilters = {
  actorType: Type.Optional(ActorTypeSchema),
  action: Type.Optional(Type.String({ minLength: 1, maxLength: 100 })),
  outcome: Type.Optional(OutcomeSchema),
  targetType: Type.Optional(Type.String({ minLength: 1, maxLength: 64 })),
  targetId: Type.Optional(Type.String({ minLength: 1, maxLength: 64 })),
  from: Type.Optional(TimeFilter),
  to: Type.Optional(TimeFilter),
  q: Type.Optional(FilterText),
};

const ServerLogQuerySchema = Type.Object({ ...serverLogFilters, ...paging }, { additionalProperties: false });
const ServerLogExportQuerySchema = Type.Object({ ...serverLogFilters, format: Type.Optional(ExportFormat) }, { additionalProperties: false });
const AuditLogQuerySchema = Type.Object({ ...auditLogFilters, ...paging }, { additionalProperties: false });
const AuditLogExportQuerySchema = Type.Object({ ...auditLogFilters, format: Type.Optional(ExportFormat) }, { additionalProperties: false });

const ServerLogPageSchema = Type.Object({ items: Type.Array(ServerLogEntrySchema), nextCursor: Nullable(Type.String()) });
const AuditLogPageSchema = Type.Object({ items: Type.Array(AuditEntrySchema), nextCursor: Nullable(Type.String()) });
const ServerLogSummarySchema = Type.Object({
  unseenWarnings: Type.Integer({ description: 'warn entries since the last "seen" marker.' }),
  unseenErrors: Type.Integer({ description: 'error and fatal entries since the last "seen" marker.' }),
});

const EXPORT_TYPES = { jsonl: 'application/x-ndjson; charset=utf-8', csv: 'text/csv; charset=utf-8' } as const;
const exportResponse = binaryResponse('The log as JSON Lines or CSV, newest first.', ['application/x-ndjson', 'text/csv']);

function timeFilter(value: string | undefined, name: string): string | undefined {
  if (value === undefined) return undefined;
  const time = Date.parse(value);
  if (Number.isNaN(time)) throw new HttpError(400, 'invalid_request', `${name} must be an ISO 8601 timestamp.`);
  return new Date(time).toISOString();
}

function cursorFrom(cursor: string | undefined): number | null {
  if (cursor === undefined) return null;
  const seq = decodeCursor(cursor);
  if (seq === null) throw new HttpError(400, 'invalid_request', 'The cursor is invalid.');
  return seq;
}

function serverFilters(query: ServerLogFilters): ServerLogFilters {
  return { level: query.level, source: query.source, q: query.q, from: timeFilter(query.from, 'from'), to: timeFilter(query.to, 'to') };
}

function auditFilters(query: AuditLogFilters): AuditLogFilters {
  return {
    actorType: query.actorType, action: query.action, outcome: query.outcome, targetType: query.targetType,
    targetId: query.targetId, q: query.q, from: timeFilter(query.from, 'from'), to: timeFilter(query.to, 'to'),
  };
}

/** Only the filters that were set, for the audit entry of an export. */
const usedFilters = (filters: object) =>
  Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== undefined));

function sendExport(reply: FastifyReply, app: string, kind: 'server' | 'audit', format: 'jsonl' | 'csv', stream: Readable) {
  reply.header('Content-Type', EXPORT_TYPES[format]);
  reply.header('Content-Disposition', `attachment; filename="${exportFileName(app, kind, format)}"`);
  // A stream is sent as is; the response schema only documents it.
  return reply.send(stream as unknown as string);
}

export function registerLogRoutes(
  fastify: FastifyInstance, context: CoreContext,
  /** The error responses every route of the app declares (API-11). */
  { errorResponses }: { errorResponses: { default: TSchema } },
): void {
  const app = fastify.withTypeProvider<TypeBoxTypeProvider>();

  // ------------------------------------------------------------- server log

  app.get('/api/admin/logs/server', {
    config: { writesData: false },
    schema: {
      operationId: 'listServerLog', tags: ['logs'], summary: 'Lists server log entries, newest first.',
      security: SECURITY.adminRead,
      querystring: ServerLogQuerySchema,
      response: { 200: ServerLogPageSchema, ...errorResponses },
    },
  }, async (request) =>
    context.logs.listServer(serverFilters(request.query), request.query.limit ?? 50, cursorFrom(request.query.cursor)));

  app.get('/api/admin/logs/server/export', {
    config: { writesData: false, audit: true },
    schema: {
      operationId: 'exportServerLog', tags: ['logs'], summary: 'Downloads the filtered server log as JSON Lines or CSV.',
      security: SECURITY.adminRead,
      querystring: ServerLogExportQuerySchema,
      response: { 200: exportResponse, ...errorResponses },
    },
  }, async (request, reply) => {
    const format = request.query.format ?? 'jsonl';
    const filters = serverFilters(request.query);
    setAudit(request, { targetType: 'server_log', details: { format, filters: usedFilters(filters) } });
    return sendExport(reply, context.config.app, 'server', format, exportStream(context.logs.iterateServer(filters), SERVER_LOG_COLUMNS, format));
  });

  app.get('/api/admin/logs/server/summary', {
    config: { writesData: false },
    schema: {
      operationId: 'getServerLogSummary', tags: ['logs'],
      summary: 'Counts the warnings and errors written since the server log was last opened.',
      security: SECURITY.adminRead,
      response: { 200: ServerLogSummarySchema, ...errorResponses },
    },
  }, async () => context.logs.serverSummary());

  app.post('/api/admin/logs/server/seen', {
    config: { writesData: false },
    schema: {
      operationId: 'markServerLogSeen', tags: ['logs'], summary: 'Marks every server log entry written so far as seen.',
      security: SECURITY.adminWrite,
      response: { 200: ServerLogSummarySchema, ...errorResponses },
    },
  }, async (request) => {
    context.logs.markServerSeen();
    setAudit(request, { targetType: 'server_log' });
    return context.logs.serverSummary();
  });

  app.delete('/api/admin/logs/server', {
    config: { writesData: false },
    schema: {
      operationId: 'clearServerLog', tags: ['logs'], summary: 'Deletes every server log entry. The audit log cannot be cleared.',
      security: SECURITY.adminWrite,
      response: { 204: NoContent, ...errorResponses },
    },
  }, async (request, reply) => {
    const deleted = context.logs.clearServer();
    setAudit(request, { targetType: 'server_log', details: { deleted } });
    return reply.status(204).send(null);
  });

  // ------------------------------------------------------------- audit log

  app.get('/api/admin/logs/audit', {
    config: { writesData: false },
    schema: {
      operationId: 'listAuditLog', tags: ['logs'], summary: 'Lists audit log entries, newest first.',
      security: SECURITY.adminRead,
      querystring: AuditLogQuerySchema,
      response: { 200: AuditLogPageSchema, ...errorResponses },
    },
  }, async (request) =>
    context.logs.listAudit(auditFilters(request.query), request.query.limit ?? 50, cursorFrom(request.query.cursor)));

  app.get('/api/admin/logs/audit/export', {
    config: { writesData: false, audit: true },
    schema: {
      operationId: 'exportAuditLog', tags: ['logs'], summary: 'Downloads the filtered audit log as JSON Lines or CSV.',
      security: SECURITY.adminRead,
      querystring: AuditLogExportQuerySchema,
      response: { 200: exportResponse, ...errorResponses },
    },
  }, async (request, reply) => {
    const format = request.query.format ?? 'jsonl';
    const filters = auditFilters(request.query);
    setAudit(request, { targetType: 'audit_log', details: { format, filters: usedFilters(filters) } });
    return sendExport(reply, context.config.app, 'audit', format, exportStream(context.logs.iterateAudit(filters), AUDIT_LOG_COLUMNS, format));
  });
}
