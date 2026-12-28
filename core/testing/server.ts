/** An app's server for its tests: a fresh data directory, Fastify's `inject()`, a signed-in Admin and members. */
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after } from 'node:test';
import type { FastifyInstance } from 'fastify';
import type { AdminMember, MemberRole, SecurityLevel } from '../lib/members';
import { buildApp } from '../server/app';
import type { AppDefinition } from '../server/app';
import type { CoreContext } from '../server/context';
import { OperationLock, asOperationOwner } from '../server/dataWrite';
import { LogStore } from '../server/logs';
import { hashPassword } from '../server/passwords';
import { insertMember } from '../server/repository/members';
import { openMigrated } from '../server/schema';
import type { AppStartup } from '../server/startup';
import { writeZip } from '../server/zip';

export const SETUP_PASSWORD = 'temporary-setup-password';
export const ADMIN = { username: 'admin', password: 'correct horse battery staple' };
export const MEMBER_PASSWORD = 'member password 1234';
export const CSRF = { 'x-agt-request': '1' };

export interface TestServer<Context extends CoreContext = CoreContext> {
  app: FastifyInstance;
  context: Context;
  dir: string;
  close(): Promise<void>;
}

export interface TestServerOptions<Context extends CoreContext = CoreContext> {
  /** The text of `config.yaml`; without it there is no file. */
  config?: string;
  setupPassword?: string | null;
  staticDir?: string;
  version?: string;
  /** Replaces what the app adds to its context, such as its secrets, which are unset otherwise. */
  own?: Partial<Omit<Context, keyof CoreContext>>;
}

export async function createTestServer<Context extends CoreContext>(
  definition: AppDefinition<Context> & AppStartup<Context>, options: TestServerOptions<Context> = {},
): Promise<TestServer<Context>> {
  const dir = mkdtempSync(path.join(tmpdir(), `${definition.name}-test-`));
  const configFile = path.join(dir, 'config.yaml');
  if (options.config) writeFileSync(configFile, options.config);
  const config = definition.loadConfig(configFile, {}, dir);
  const core: CoreContext = {
    config,
    db: openMigrated(config.databaseFile, definition.schema),
    logs: LogStore.open(config.logDatabaseFile),
    setupPassword: options.setupPassword === undefined ? SETUP_PASSWORD : options.setupPassword,
    version: options.version ?? 'test',
    operation: new OperationLock(),
  };
  // `ownContext` returns everything the app's context has besides the core's.
  const context = { ...core, ...definition.ownContext({}), ...options.own } as unknown as Context;
  const app = await buildApp(definition, context, { staticDir: options.staticDir });
  return {
    app,
    context,
    dir,
    close: async () => {
      await app.close();
      context.db.close();
      context.logs.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

/** Wraps `create` so that every server it made is closed after the file's tests. */
export function closedAfterTests<Args extends unknown[], Server extends { close(): Promise<void> }>(create: (...args: Args) => Promise<Server>) {
  const servers: Server[] = [];
  after(async () => { for (const server of servers) await server.close(); });
  return async (...args: Args): Promise<Server> => {
    const server = await create(...args);
    servers.push(server);
    return server;
  };
}

type AnyServer = Pick<TestServer, 'app' | 'context'>;

export function cookieFrom(response: { headers: Record<string, unknown> }): string {
  const header = response.headers['set-cookie'];
  const value = Array.isArray(header) ? header[0] : String(header ?? '');
  return value.split(';')[0];
}

/** Creates the admin account and returns the Admin's cookie. */
export async function setupAdmin(server: AnyServer): Promise<string> {
  const response = await server.app.inject({
    method: 'POST', url: '/api/setup', headers: CSRF, payload: { setupPassword: SETUP_PASSWORD, ...ADMIN },
  });
  if (response.statusCode !== 201) throw new Error(`Setup failed: ${response.body}`);
  return cookieFrom(response);
}

export interface MemberInput {
  username: string;
  displayName: string;
  role: MemberRole;
  securityLevel?: SecurityLevel;
  password?: string;
}

/** Creates a local member directly, as the Members tab would. */
export async function createMember(server: AnyServer, { username, password = MEMBER_PASSWORD, securityLevel = 0, ...member }: MemberInput): Promise<AdminMember> {
  const passwordHash = await hashPassword(password);
  return asOperationOwner(() => insertMember(server.context.db, { id: randomUUID(), ...member, securityLevel, credentials: { username, passwordHash } }));
}

/** Signs a local member in and returns their cookie. */
export async function memberCookie(server: AnyServer, username: string, password = MEMBER_PASSWORD, rememberMe?: boolean): Promise<string> {
  const response = await server.app.inject({
    method: 'POST', url: '/api/member/login', headers: CSRF, payload: { username, password, ...(rememberMe === undefined ? {} : { rememberMe }) },
  });
  if (response.statusCode !== 200) throw new Error(`Member sign-in failed: ${response.body}`);
  return cookieFrom(response);
}

export interface MultipartFile { name: string; fileName: string; contentType: string; data: Buffer }

export function multipart(fields: Record<string, string>, files: MultipartFile[] = []) {
  const boundary = `----agt${Math.random().toString(16).slice(2)}`;
  const chunks: Buffer[] = [];
  for (const [name, value] of Object.entries(fields)) {
    chunks.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`));
  }
  for (const file of files) {
    chunks.push(Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="${file.name}"; filename="${file.fileName}"\r\nContent-Type: ${file.contentType}\r\n\r\n`,
    ));
    chunks.push(file.data, Buffer.from('\r\n'));
  }
  chunks.push(Buffer.from(`--${boundary}--\r\n`));
  return { payload: Buffer.concat(chunks), headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } };
}

export async function makeZip(dir: string, name: string, files: { name: string; data?: Buffer | string }[]): Promise<Buffer> {
  const zipPath = path.join(dir, name);
  await writeZip(zipPath, files);
  return readFileSync(zipPath);
}

/** A 1×1 image. */
export const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);
