/** A small app that posts to two Discord webhooks when a note is written. */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Type } from '@sinclair/typebox';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '@agt/core/server/app';
import type { AppDefinition } from '@agt/core/server/app';
import {
  BACKUP_SETTINGS, CORE_SECTIONS, LOG_SETTINGS, SESSION_SETTINGS, parseConfig, resolveCoreConfig, siteSettings,
} from '@agt/core/server/config';
import { OperationLock } from '@agt/core/server/dataWrite';
import { LogStore } from '@agt/core/server/logs';
import { openMigrated } from '@agt/core/server/schema';
import { defineSettings } from '@agt/core/server/settings';
import type { AppStartup } from '@agt/core/server/startup';
import { discordSection, discordSettings, readDiscordWebhooks, resolveDiscord } from '../../server/config';
import type { DiscordContext } from '../../server/config';
import { DISCORD_SCHEMA, giveUpRestoredMessages } from '../../server/outbox';
import { discordRoutes } from '../../server/routes';
import type { DiscordMessages } from '../../server/sender';
import { logDiscordUnavailable } from '../../server/status';

const APP = 'agt-example';
export const CSRF = { 'x-agt-request': '1' };

const WEBHOOKS = { news: 'new notes', staff: 'notes to check' };
const ConfigSchema = Type.Object({ ...CORE_SECTIONS, discord: discordSection(WEBHOOKS) }, { additionalProperties: false });

export function readConfig(text: string, dir = '/srv'): DiscordContext['config'] {
  const file = parseConfig(ConfigSchema, text);
  const { discord, ...shared } = file;
  return {
    ...resolveCoreConfig(shared, text, path.join(dir, 'config.yaml'), { app: APP, port: 8099, envHost: undefined, baseDir: dir }),
    file,
    discord: resolveDiscord(discord),
  };
}

export const readWebhooks = (env: NodeJS.ProcessEnv) => readDiscordWebhooks(APP, WEBHOOKS, env);

/** A note is a text that stands for itself; an empty one may no longer be sent. */
const noteOf = (db: DiscordContext['db'], id: string) => (db.prepare('SELECT text FROM notes WHERE id = ?').get(id) as { text: string } | undefined)?.text ?? '';
export const MESSAGES: DiscordMessages<DiscordContext> = {
  siteTitle: () => 'Example',
  message: (context, { subjectId }) => {
    const text = noteOf(context.db, subjectId);
    return text ? { title: 'A note', text, link: { label: 'Read', path: `/?note=${subjectId}` } } : null;
  },
  subjectTitle: noteOf,
};

export const EXAMPLE: AppDefinition<DiscordContext> & Pick<AppStartup<DiscordContext>, 'logWarnings'> = {
  title: 'AGT Example',
  schema: {
    migrations: [{ version: 1, name: '0001_initial', sql: 'CREATE TABLE notes (id TEXT PRIMARY KEY NOT NULL, text TEXT NOT NULL) STRICT;' }],
    tables: ['notes'],
    libraries: [DISCORD_SCHEMA],
  },
  settings: defineSettings({ ...siteSettings('Example'), ...BACKUP_SETTINGS, ...SESSION_SETTINGS, ...discordSettings(APP, WEBHOOKS), ...LOG_SETTINGS }),
  contentCounts: () => ({}),
  api: { title: 'Example API', description: 'An example.', tags: [{ name: 'discord', description: 'Discord.' }] },
  errorResponses: {
    default: Type.Object({
      error: Type.String(), message: Type.String(),
      fields: Type.Optional(Type.Array(Type.Object({ field: Type.String(), code: Type.String(), message: Type.String() }))),
      params: Type.Optional(Type.Record(Type.String(), Type.Union([Type.String(), Type.Number()]))),
    }),
  },
  routes: (context) => discordRoutes(context, MESSAGES),
  onRestore: giveUpRestoredMessages,
  logWarnings: logDiscordUnavailable,
};

export interface TestServer { app: FastifyInstance; context: DiscordContext; close: () => Promise<void> }

export async function createTestServer({ config: text, discordWebhooks }: { config: string; discordWebhooks: DiscordContext['discordWebhooks'] }): Promise<TestServer> {
  const dir = mkdtempSync(path.join(tmpdir(), 'agt-discord-'));
  const config = readConfig(text, dir);
  const context: DiscordContext = {
    config, db: openMigrated(config.databaseFile, EXAMPLE.schema), logs: LogStore.open(config.logDatabaseFile),
    setupPassword: 'temporary-setup-password', version: '1.2.3', operation: new OperationLock(), discordWebhooks,
  };
  const app = await buildApp(EXAMPLE, context);
  return {
    app,
    context,
    close: async () => {
      await app.close();
      context.db.close();
      context.logs.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

export const cookieFrom = (response: { headers: Record<string, unknown> }): string => String(response.headers['set-cookie']).split(';')[0];

/** Creates the Admin. Returns their cookie. */
export async function setupAdmin({ app }: TestServer): Promise<string> {
  const response = await app.inject({
    method: 'POST', url: '/api/setup', headers: CSRF,
    payload: { setupPassword: 'temporary-setup-password', username: 'admin', password: 'correct horse battery staple' },
  });
  if (response.statusCode !== 201) throw new Error(`Setup failed: ${response.body}`);
  return cookieFrom(response);
}
