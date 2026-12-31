/**
 * The table of routes (SRV-12). Every route is one entry that states who may use it, its limit, whether it is audited
 * and whether it writes data; the core enforces that from the entry, so no handler has to. An app gives its entries
 * in `AppDefinition.routes`, and registering a route any other way stops the start.
 */
import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import type { TSchema } from '@sinclair/typebox';
import type {
  ContextConfigDefault, FastifyInstance, FastifyRequest, RawReplyDefaultExpression, RawRequestDefaultExpression, RawServerDefault,
  RouteGenericInterface, RouteHandlerMethod,
} from 'fastify';
import type { CoreContext } from './context';
import { SECURITY } from './openapi';

/**
 * Who may use a route (AUTH-9, MEM-5): anyone; the Admin; a signed-in member; or a `viewer`, anyone, with the member's
 * rights if a member is signed in.
 */
export type RouteAuth = 'none' | 'admin' | 'member' | 'viewer';

/** The schemas of a request and of its successful answers. The core adds the error answer. */
export interface RouteSchemas {
  params?: TSchema;
  querystring?: TSchema;
  body?: TSchema;
  response?: Record<number, unknown>;
}

/** What the API document says about a route (API-11), or `hide` for one it leaves out. */
type RouteDocs =
  | { hide?: undefined; operationId: string; tag: string; summary: string; description?: string }
  | { hide: true; operationId?: undefined; tag?: undefined; summary?: undefined; description?: undefined };

/** A limit that `rateLimits.*` does not have, such as one that the Admin sets in the dashboard. */
export interface OwnRateLimit {
  /** Asked at every request, so that a changed setting holds at once. */
  limit: () => { max: number; windowMinutes: number };
  /** Counts per signed-in member instead of per address. */
  perMember?: true;
}

interface RouteRules {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** Under `/api/`, or a page or file path for a hidden route, such as an uploaded image. */
  url: string;
  auth: RouteAuth;
  /** Only with `auth: 'none'`: `true` for a write, such as a sign-in. Every write needs the CSRF header (SEC-5). */
  csrf?: true;
  /** Whether it changes the main database or `uploads/` (BAK-8). Sessions and the logs are not data. */
  writesData: boolean;
  /** Audits a GET route, such as a download or an export (LOG-11). Every write is audited anyway. */
  audit?: true;
  /** The `rateLimits.*` setting that limits it (SEC-7), or a limit of the app's own. Each route counts on its own. */
  rateLimit?: keyof CoreContext['config']['rateLimits'] | OwnRateLimit;
  /** A request without a body counts as one with `{}`. */
  bodyOptional?: true;
  /** The form of a multipart body, for the API document: the handler reads and checks the parts itself. */
  multipart?: { readonly [key: string]: unknown };
  /** Slow work before the data write and outside the write lock, such as asking another service (IAM-6). */
  prepare?: (request: FastifyRequest) => Promise<void>;
  /** Runs once the work of a data-writing route has ended, however it ended. */
  settle?: (request: FastifyRequest) => void;
}

type TypedHandler<Schemas extends RouteSchemas> = RouteHandlerMethod<
  RawServerDefault, RawRequestDefaultExpression, RawReplyDefaultExpression, RouteGenericInterface, ContextConfigDefault, Schemas, TypeBoxTypeProvider
>;

export type RouteDefinition = RouteRules & RouteDocs & { schema: RouteSchemas; handler: RouteHandlerMethod };

/** Writes one entry; the request and the answer get their types from the entry's schemas. */
export function route<const Schemas extends RouteSchemas>(
  definition: RouteRules & RouteDocs & { schema: Schemas; handler: TypedHandler<Schemas> },
): RouteDefinition {
  return definition as unknown as RouteDefinition;
}

declare module 'fastify' {
  interface FastifyInstance {
    /** Every route under `/api/`, for tests that go through all of them. */
    apiRoutes: readonly RouteDefinition[];
  }
  interface FastifyContextConfig {
    /** The table's entry, from which the hooks decide. */
    entry?: RouteDefinition;
  }
}

export const isWrite = (method: string): boolean => method !== 'GET' && method !== 'HEAD';

export const ADMIN_LOGIN_ROUTE = '/api/admin/login';

/** What is wrong with one entry, or null. */
function problemOf(entry: RouteDefinition, hasMembers: boolean): string | null {
  const { url, auth, csrf } = entry;
  const write = isWrite(entry.method);
  if (!url.startsWith('/api/') && !entry.hide) return 'is not under /api/, so it needs hide: true';
  if ((auth === 'admin') !== (url.startsWith('/api/admin/') && url !== ADMIN_LOGIN_ROUTE)) {
    return "needs auth: 'admin' exactly when it is under /api/admin/";
  }
  // Under /api/member/, only the sign-ins are open.
  if (url.startsWith('/api/member/') ? auth !== 'member' && !csrf : auth === 'member') {
    return "needs auth: 'member' exactly when it is under /api/member/";
  }
  if ((auth === 'member' || auth === 'viewer') && !hasMembers) return 'is for members, but the app has none';
  if (auth === 'viewer' && write) return "changes something, so auth: 'viewer' is not enough";
  if ((csrf === true) !== (auth === 'none' && write)) return "needs csrf: true exactly when it is a write with auth: 'none'";
  if (typeof entry.rateLimit === 'object' && entry.rateLimit.perMember && auth !== 'member') return "counts per member, so it needs auth: 'member'";
  if ((entry.prepare || entry.settle) && !entry.writesData) return 'has prepare or settle, which only run with writesData: true';
  // Without one, Fastify would write the answer with the error's schema.
  if (!entry.hide && !Object.keys(entry.schema.response ?? {}).some((status) => status.startsWith('2'))) return 'has no schema for its answer';
  return null;
}

/** Refuses a table with an entry that contradicts itself, or with two entries for one route or operation. */
export function checkRoutes(table: readonly RouteDefinition[], { hasMembers }: { hasMembers: boolean }): void {
  const names = new Map<string, string>();
  for (const entry of table) {
    const label = `${entry.method} ${entry.url}`;
    const problem = problemOf(entry, hasMembers);
    if (problem) throw new Error(`The route ${label} ${problem}.`);
    // `/a/:id` and `/a/:name` are the same route.
    for (const name of [`${entry.method} ${entry.url.replace(/:\w+/g, ':')}`, ...(entry.operationId ? [entry.operationId] : [])]) {
      const other = names.get(name);
      if (other) throw new Error(`Two routes collide on ${name}: ${other} and ${label}.`);
      names.set(name, label);
    }
  }
}

function securityOf({ auth, csrf, method }: RouteDefinition) {
  if (auth === 'admin') return isWrite(method) ? SECURITY.adminWrite : SECURITY.adminRead;
  if (auth === 'member') return isWrite(method) ? SECURITY.memberWrite : SECURITY.memberRead;
  if (auth === 'viewer') return SECURITY.viewer;
  return csrf ? SECURITY.csrf : SECURITY.public;
}

function rateLimitOf(rule: NonNullable<RouteDefinition['rateLimit']>, context: CoreContext) {
  const { limit, perMember }: OwnRateLimit = typeof rule === 'string' ? { limit: () => context.config.rateLimits[rule] } : rule;
  return {
    max: () => limit().max,
    timeWindow: () => limit().windowMinutes * 60_000,
    // The authentication hook has run by now.
    ...(perMember ? { keyGenerator: (request: FastifyRequest) => `member:${request.member!.id}` } : {}),
  };
}

export interface RoutesOptions {
  /** The error responses every route of the app declares (API-11). */
  errorResponses: { default: TSchema };
}

/**
 * Stops the start when a route is registered that the table does not have. Call the result once the table is
 * registered, before the core adds the built pages.
 */
export function guardRoutes(app: FastifyInstance): () => void {
  let guarding = true;
  app.addHook('onRoute', (added) => {
    if (guarding && !added.config?.entry) {
      throw new Error(`${String(added.method)} ${added.url} is not in the table of routes: add it to the app's routes (SRV-12).`);
    }
  });
  return () => { guarding = false; };
}

/** Registers every entry, with everything that follows from it. */
export function registerRoutes(app: FastifyInstance, context: CoreContext, table: readonly RouteDefinition[], { errorResponses }: RoutesOptions): void {
  app.decorate('apiRoutes', table.filter((entry) => entry.url.startsWith('/api/')));
  for (const entry of table) {
    const { method, url, writesData, audit, bodyOptional, multipart, prepare, settle, schema, handler } = entry;
    app.route({
      method, url,
      config: {
        entry, writesData, audit, multipartBody: multipart, prepare, settle,
        ...(entry.rateLimit ? { rateLimit: rateLimitOf(entry.rateLimit, context) } : {}),
      },
      schema: entry.hide ? { hide: true, ...schema } : {
        operationId: entry.operationId, tags: [entry.tag], summary: entry.summary,
        ...(entry.description ? { description: entry.description } : {}),
        security: securityOf(entry),
        ...schema,
        response: { ...schema.response, ...errorResponses },
      },
      ...(bodyOptional ? { preValidation: async (request: FastifyRequest) => { request.body ??= {}; } } : {}),
      handler,
    });
  }
}
