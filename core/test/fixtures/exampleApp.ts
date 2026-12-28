/** The notes app as a whole app, with one page of its own that other sites may frame. */
import { readFileSync } from 'node:fs';
import { Type } from '@sinclair/typebox';
import type { AppDefinition } from '../../server/app';
import { resolveCoreConfig } from '../../server/config';
import type { CoreContext } from '../../server/context';
import { HttpError } from '../../server/http';
import { route } from '../../server/route';
import type { AppStartup } from '../../server/startup';
import { NOTES, settings } from './notesApp';

/** What the app's `onSettingsChange` saw. The title "Fail" makes it throw. */
export const settingsChanges: { before: unknown; after: unknown }[] = [];

export interface ExampleContext extends CoreContext { apiKey: string | null }

const errorResponses = {
  default: Type.Object({
    error: Type.String(), message: Type.String(),
    fields: Type.Optional(Type.Array(Type.Object({ field: Type.String(), code: Type.String(), params: Type.Optional(Type.Record(Type.String(), Type.Number())) }))),
    params: Type.Optional(Type.Record(Type.String(), Type.Union([Type.String(), Type.Number()]))),
  }),
};

export const EXAMPLE: AppDefinition<ExampleContext> & AppStartup<ExampleContext> = {
  ...NOTES,
  name: 'agt-example',
  settings,
  api: { title: 'Example API', description: 'An example.', tags: [] },
  errorResponses,
  fieldError: (field, code, label, params) => ({ field, code, message: `${label}: ${code}`, params }),
  embedPages: () => [
    { path: '/embed', file: 'embed.html', allowedOrigins: ['https://example.org'] },
    { path: '/closed', file: 'closed.html', allowedOrigins: [] },
  ],
  onSettingsChange: (context, before) => {
    const after = settings.setting(context, 'site.title');
    if (after === 'Fail') throw new Error('The change failed');
    settingsChanges.push({ before: before['site.title'], after });
  },
  routes: () => [
    route({
      method: 'GET', url: '/api/broken', auth: 'none', writesData: false,
      operationId: 'break', tag: 'example', summary: 'Always fails.',
      schema: { response: { 200: Type.Object({}) } },
      handler: () => { throw new Error('It broke'); },
    }),
    route({
      method: 'GET', url: '/api/limited', auth: 'none', writesData: false, rateLimit: 'login',
      operationId: 'getLimited', tag: 'example', summary: 'Counts its requests.',
      schema: { response: { 200: Type.Object({ ok: Type.Boolean() }) } },
      handler: () => ({ ok: true }),
    }),
    route({
      method: 'GET', url: '/api/refused', auth: 'none', writesData: false,
      operationId: 'getRefused', tag: 'example', summary: 'Always refuses.',
      schema: { response: { 200: Type.Object({}) } },
      handler: () => { throw new HttpError(409, 'conflict', 'Changed.', undefined, { version: 2 }); },
    }),
    route({
      method: 'POST', url: '/api/notes', auth: 'none', csrf: true, writesData: false,
      operationId: 'createNote', tag: 'example', summary: 'Checks a note.',
      schema: {
        body: Type.Object({
          text: Type.String({ minLength: 1, maxLength: 5 }), code: Type.Optional(Type.String({ minLength: 3 })),
          count: Type.Optional(Type.Integer({ minimum: 1, maximum: 9 })), tags: Type.Optional(Type.Array(Type.String(), { maxItems: 1 })),
        }, { additionalProperties: false }),
        response: { 200: Type.Object({ ok: Type.Boolean() }) },
      },
      handler: () => ({ ok: true }),
    }),
  ],
  // The test's "config.yaml" is JSON with the port and the data directory.
  loadConfig: (filePath) => {
    const text = readFileSync(filePath, 'utf8');
    return resolveCoreConfig(JSON.parse(text) as object, text, filePath, { app: 'agt-example', port: 8099, envHost: undefined, baseDir: '/srv' });
  },
  ownContext: (env) => {
    if (env.AGT_EXAMPLE_API_KEY === 'wrong') throw new Error('AGT_EXAMPLE_API_KEY is not a key.');
    return { apiKey: env.AGT_EXAMPLE_API_KEY ?? null };
  },
  logWarnings: (log, context) => { if (!context.apiKey) log.warn({ source: 'config' }, 'Set AGT_EXAMPLE_API_KEY.'); },
};
