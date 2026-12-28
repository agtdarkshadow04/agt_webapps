/** A small app with members who sign in with their AGT account. */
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
import { AGT_SIGN_IN_SCHEMA } from '../../server/accounts';
import { iamSection, iamSettings, resolveIam } from '../../server/config';
import type { AgtSignInContext } from '../../server/config';
import { agtSignInMethod } from '../../server/method';

const APP = 'agt-example';
export const MEMBER_SESSION_COOKIE = 'agt_example_member_session';
export const CSRF = { 'x-agt-request': '1' };

/** Least powerful first. */
const ROLES = ['Reader', 'Writer', 'Editor'] as const;
const ConfigSchema = Type.Object({ ...CORE_SECTIONS, iam: iamSection(ROLES) }, { additionalProperties: false });

export function readConfig(text: string, dir = '/srv'): AgtSignInContext['config'] {
  const file = parseConfig(ConfigSchema, text);
  const { iam, ...shared } = file;
  return {
    ...resolveCoreConfig(shared, text, path.join(dir, 'config.yaml'), { app: APP, port: 8099, envHost: undefined, baseDir: dir }),
    file,
    iam: resolveIam(iam, 'Reader'),
  };
}

export const EXAMPLE: AppDefinition<AgtSignInContext> = {
  title: 'AGT Example',
  schema: {
    migrations: [{ version: 1, name: '0001_initial', sql: 'CREATE TABLE notes (text TEXT NOT NULL) STRICT;' }],
    tables: ['notes'],
    libraries: [AGT_SIGN_IN_SCHEMA],
  },
  settings: defineSettings({ ...siteSettings('Example'), ...BACKUP_SETTINGS, ...SESSION_SETTINGS, ...iamSettings(APP), ...LOG_SETTINGS }),
  contentCounts: () => ({}),
  api: { title: 'Example API', description: 'An example.', tags: [] },
  errorResponses: {
    default: Type.Object({
      error: Type.String(), message: Type.String(),
      fields: Type.Optional(Type.Array(Type.Object({ field: Type.String(), code: Type.String(), message: Type.String() }))),
      params: Type.Optional(Type.Record(Type.String(), Type.Union([Type.String(), Type.Number()]))),
    }),
  },
  members: { roles: ROLES, securityLevels: true, signInMethods: [agtSignInMethod()] },
  routes: () => [],
};

export interface TestServer { app: FastifyInstance; context: AgtSignInContext; close: () => Promise<void> }

export async function createTestServer({ config: text, iamApiKey }: { config: string; iamApiKey: string | null }): Promise<TestServer> {
  const dir = mkdtempSync(path.join(tmpdir(), 'agt-sign-in-'));
  const config = readConfig(text, dir);
  const context: AgtSignInContext = {
    config, db: openMigrated(config.databaseFile, EXAMPLE.schema), logs: LogStore.open(config.logDatabaseFile),
    setupPassword: 'temporary-setup-password', version: '1.2.3', operation: new OperationLock(), iamApiKey,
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
