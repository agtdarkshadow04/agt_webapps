/**
 * The server every app runs (SRV-2): Fastify with the shared hooks, error handling, routes and pages, in the one order
 * that is safe. An app describes itself in an `AppDefinition` and adds its own routes in `register`.
 */
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import fastifyCookie from '@fastify/cookie';
import fastifyMultipart from '@fastify/multipart';
import fastifyRateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import { Type } from '@sinclair/typebox';
import type { TSchema } from '@sinclair/typebox';
import Fastify, { LogController } from 'fastify';
import type { FastifyBaseLogger, FastifyInstance } from 'fastify';
import { registerAdminAuth } from './adminAuth';
import { registerAudit } from './audit';
import { registerAuthentication } from './authentication';
import type { AppAuthentication } from './authentication';
import type { BackupDefinition } from './backup';
import { registerBackupRoutes } from './backupRoutes';
import type { CoreContext } from './context';
import { registerOperationLock } from './dataWrite';
import { BODY_LIMIT_BYTES, registerErrorHandler } from './errorHandler';
import type { FieldErrorBuilder } from './errorHandler';
import { NO_STORE, registerHeaders } from './headers';
import type { EmbedPage } from './headers';
import { HttpError } from './http';
import { registerLogRoutes } from './logRoutes';
import { createLogger, scheduleRetention } from './logs';
import { SECURITY, registerOpenApi } from './openapi';
import type { ApiDescription } from './openapi';
import { isRecoveryRequest, signedInAdmin } from './session';
import type { SettingValues } from './settings';
import { registerSettingsRoutes } from './settingsRoutes';

/** Everything the core needs to know about an app: what a backup needs, and what is here. */
export interface AppDefinition<Context extends CoreContext = CoreContext> extends BackupDefinition {
  /** What the API document says about the app (API-10). */
  api: ApiDescription;
  /** The error responses every route of the app declares (API-11). */
  errorResponses: { default: TSchema };
  fieldError: FieldErrorBuilder;
  /** The app's own authentication modes. The Admin's routes are the core's. */
  authentication: (context: Context) => AppAuthentication<string>;
  /**
   * Does what has to follow a settings change, in the same transaction, such as ending sessions. `before` holds the
   * values until now; if it throws, nothing is changed.
   */
  onSettingsChange?: (context: Context, before: SettingValues) => void;
  /** Adds the app's routes and jobs. */
  register: (app: FastifyInstance, context: Context) => void | Promise<void>;
  /** Pages other sites may show in a frame. Left out by an app without one. */
  embedPages?: (context: Context) => EmbedPage[];
}

export interface BuildOptions {
  /**
   * The pino logger from `createLogger()` (stdout + server log). Without one,
   * entries still go to the server log but not to stdout.
   */
  logger?: FastifyBaseLogger;
  /** Directory with the built pages (`dist/`). Skipped when it does not exist. */
  staticDir?: string;
}

export async function buildApp<Context extends CoreContext>(
  definition: AppDefinition<Context>, context: Context, options: BuildOptions = {},
): Promise<FastifyInstance> {
  const { errorResponses, fieldError } = definition;
  const embedPages = definition.embedPages?.(context) ?? [];
  const app = Fastify({
    loggerInstance: options.logger ?? createLogger(context.logs, 'silent', null),
    // Access logs describe user activity, which the audit log covers (LOG-6).
    logController: new LogController({ disableRequestLogging: true }),
    // Request IDs link an audit entry to the server log entry of the same request.
    genReqId: () => randomUUID(),
    trustProxy: context.config.trustProxy,
    bodyLimit: BODY_LIMIT_BYTES,
    // An undeclared property answers 400 validation_failed instead of being dropped.
    ajv: { customOptions: { removeAdditional: false } },
  }).withTypeProvider<TypeBoxTypeProvider>();

  // Cookies first: the lock's onRequest hook reads the session cookie of a failed restore's recovery session.
  await app.register(fastifyCookie);
  registerOperationLock(app, context.operation, (request) => isRecoveryRequest(context, request));
  // After the lock, so no session is looked up during a restore.
  registerAuthentication(app, context, definition.authentication(context));
  await registerOpenApi(app, context, definition.api);
  registerAudit(app, {
    logs: context.logs,
    adminName: (request) => signedInAdmin(context, request),
  });
  scheduleRetention(app, {
    logs: context.logs, limits: () => definition.settings.retentionLimits(context), runJob: (job, run) => context.operation.runJob(job, run),
  });
  await app.register(fastifyMultipart, { throwFileSizeLimit: true });
  await app.register(fastifyRateLimit, {
    global: false,
    // Thrown by the plugin, so the error handler answers it like every other error, with params (API-6).
    errorResponseBuilder: (_request, rate) => {
      const retryAfterSeconds = Math.max(1, Math.ceil(rate.ttl / 1000));
      return new HttpError(429, 'rate_limited', `Too many requests. Try again in ${retryAfterSeconds} seconds.`, undefined, { retryAfterSeconds });
    },
  });
  registerHeaders(app, embedPages);
  registerErrorHandler(app, fieldError);

  app.get('/api/health', {
    config: { writesData: false },
    schema: {
      operationId: 'getHealth', tags: ['public'], summary: 'Checks that the server and database respond.',
      security: SECURITY.public,
      response: {
        200: Type.Object({
          status: Type.Union([Type.Literal('ok'), Type.Literal('maintenance')], {
            description: '`maintenance` while a restore runs (SRV-11); the database is not queried then.',
          }),
        }),
        ...errorResponses,
      },
    },
  }, async () => {
    if (context.operation.maintenance) return { status: 'maintenance' as const };
    context.db.prepare('SELECT 1').get();
    return { status: 'ok' as const };
  });
  await registerAdminAuth(app, context, { errorResponses, fieldError });
  registerSettingsRoutes(app, context, definition);
  registerLogRoutes(app, context, { errorResponses });
  registerBackupRoutes(app, context, definition, { errorResponses });

  await definition.register(app, context);

  const { staticDir } = options;
  if (staticDir && existsSync(path.join(staticDir, 'index.html'))) await registerPages(app, staticDir, embedPages);
  app.setNotFoundHandler((request, reply) => {
    reply.status(404).send({ error: 'not_found', message: `${request.method} ${request.url.split('?')[0]} was not found.` });
  });
  return app;
}

/** The built pages (SRV-9): the app at `/`, its dashboard at `/admin`, and its embed pages. */
async function registerPages(app: FastifyInstance, staticDir: string, embedPages: readonly EmbedPage[]): Promise<void> {
  await app.register(fastifyStatic, {
    root: staticDir,
    index: false,
    wildcard: true,
    setHeaders: (response, filePath) => {
      if (filePath.includes(`${path.sep}assets${path.sep}`)) {
        response.header('Cache-Control', 'public, max-age=31536000, immutable');
      } else {
        response.header('Cache-Control', NO_STORE);
      }
    },
  });
  app.get('/', (_request, reply) => reply.header('Cache-Control', NO_STORE).sendFile('index.html'));
  app.get('/admin', (_request, reply) => reply.header('Cache-Control', NO_STORE).sendFile('admin.html'));
  app.get('/admin/', (_request, reply) => reply.redirect('/admin'));
  for (const page of embedPages) {
    // Only at its own path (EMB-1): never under its file's name, nor with a trailing slash.
    app.get(page.path, (_request, reply) => reply.header('Cache-Control', NO_STORE).sendFile(page.file));
    app.get(`/${page.file}`, (_request, reply) => reply.callNotFound());
    app.get(`${page.path}/`, (_request, reply) => reply.callNotFound());
  }
}
