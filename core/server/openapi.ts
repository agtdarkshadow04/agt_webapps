/**
 * OpenAPI 3.1 document generated from the route schemas (AGT web app spec
 * API-10..13). Registered before any route so @fastify/swagger sees them all.
 * The document is served at GET /api/openapi.json.
 */
import fastifySwagger from '@fastify/swagger';
import { Type } from '@sinclair/typebox';
import type { FastifyInstance, FastifySchema } from 'fastify';
import { cookieName } from './config';
import type { CoreContext } from './context';
import { CSRF_HEADER } from './session';

declare module 'fastify' {
  interface FastifyInstance {
    /** Every /api/ route registered on the app (HEAD excluded); used by the OpenAPI completeness test. */
    apiRoutes: { method: string; url: string; hidden: boolean; audit: boolean }[];
  }
  interface FastifyContextConfig {
    /**
     * Documentation-only schema of a multipart/form-data body. Fastify cannot
     * validate multipart bodies with a schema (the handler reads the parts),
     * so it is added to the OpenAPI document only.
     */
    multipartBody?: { readonly [key: string]: unknown };
  }
}

/** Security requirements, as used in route schemas. */
export const SECURITY = {
  /** Anonymous; no cookie or header needed. */
  public: [],
  /** Anonymous, but the CSRF header is required (first-run setup and login). */
  csrf: [{ csrfHeader: [] }],
  /** Admin reads: a valid session cookie. */
  adminRead: [{ sessionCookie: [] }],
  /** Admin writes: a valid session cookie and the CSRF header. */
  adminWrite: [{ sessionCookie: [], csrfHeader: [] }],
  /** Member reads: a valid member session cookie (MEM-10). */
  memberRead: [{ memberSessionCookie: [] }],
  /** Reading articles (#7): anonymous, or with the member session cookie to read at the member's level. */
  viewer: [{}, { memberSessionCookie: [] }],
  /** Member writes: a valid member session cookie and the CSRF header. */
  memberWrite: [{ memberSessionCookie: [], csrfHeader: [] }],
} as const;

/** A binary success response with the given media types (errors stay JSON through the `default` response). */
export const binaryResponse = (description: string, mediaTypes: string[]) => ({
  description,
  content: Object.fromEntries(mediaTypes.map((mediaType) => [mediaType, { schema: Type.String({ format: 'binary' }) }])),
});

/** What the document says about the app. */
export interface ApiDescription {
  title: string;
  /** Which routes need which session. The core adds the CSRF header and the error body. */
  description: string;
  /** The groups of routes, in the order they are shown. */
  tags: { name: string; description: string }[];
}

export async function registerOpenApi(app: FastifyInstance, { version, config }: CoreContext, api: ApiDescription): Promise<void> {
  const apiRoutes: FastifyInstance['apiRoutes'] = [];
  app.decorate('apiRoutes', apiRoutes);
  app.addHook('onRoute', (route) => {
    if (!route.url.startsWith('/api/')) return;
    for (const method of ([] as string[]).concat(route.method)) {
      if (method !== 'HEAD') {
        apiRoutes.push({ method, url: route.url, hidden: route.schema?.hide === true, audit: route.config?.audit === true });
      }
    }
  });

  await app.register(fastifySwagger, {
    openapi: {
      openapi: '3.1.0',
      info: {
        title: api.title,
        version,
        description:
          `${api.description} State-changing admin, member, setup and sign-in requests also need the \`${CSRF_HEADER}: 1\` header. `
          + 'Errors use the ErrorBody shape. Server messages are English.',
      },
      tags: api.tags,
      components: {
        securitySchemes: {
          sessionCookie: { type: 'apiKey', in: 'cookie', name: cookieName(config.app, 'session') },
          memberSessionCookie: { type: 'apiKey', in: 'cookie', name: cookieName(config.app, 'member_session') },
          csrfHeader: { type: 'apiKey', in: 'header', name: CSRF_HEADER, description: 'Must be "1".' },
        },
      },
    },
    transform: ({ schema, url, route }) => {
      const multipartBody = route.config?.multipartBody;
      if (!multipartBody) return { schema, url };
      const documented: FastifySchema = { ...schema, body: multipartBody, consumes: ['multipart/form-data'] };
      return { schema: documented, url };
    },
  });

  app.get('/api/openapi.json', { config: { writesData: false }, schema: { hide: true } }, async () => app.swagger());
}
