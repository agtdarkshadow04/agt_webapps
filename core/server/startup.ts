/**
 * Starting an app (SRV-7, SRV-8): the configuration, the restore check, both databases, the server, and shutting down.
 * The app's `server/index.ts` only calls `startServer()`, and is the one file that reads `process.env` (SRV-1).
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { FastifyBaseLogger } from 'fastify';
import { buildApp } from './app';
import type { AppDefinition } from './app';
import { backupBeforeUpgrade, storedFile } from './backup';
import { ConfigError, envName } from './config';
import type { CoreContext } from './context';
import { OperationLock } from './dataWrite';
import { LOG_SCHEMA_VERSION, LogStore, createLogger } from './logs';
import { getAdmin } from './repository/admin';
import { clearCompletedRestore, restoreRefusal } from './restoreMarker';
import { earlierVersion, latestVersions, migrate, unsupportedSchema } from './schema';
import type { OwnedMigration } from './schema';
import { openSqlite } from './sqlite';
import type { Db, Migration } from './sqlite';

/** How an app starts, besides what it is. */
export interface AppStartup<Context extends CoreContext = CoreContext> {
  /** The app's package name, such as `agt-example`. Its variables are named after it (CFG-2). */
  name: string;
  /** Reads and checks `config.yaml`. A missing file means "all defaults". Relative storage paths resolve against `baseDir`. */
  loadConfig: (filePath: string, env: NodeJS.ProcessEnv, baseDir: string) => Context['config'];
  /** What the app adds to the context, such as its secrets. A thrown error refuses the start, so it never holds a secret's value. */
  ownContext: (env: NodeJS.ProcessEnv) => Omit<Context, keyof CoreContext>;
  /** Logs what the app's settings are missing, at every start (LOG-8). */
  logWarnings?: (log: FastifyBaseLogger, context: Context) => void;
}

/**
 * The one line the server prints before it exits 1 (SRV-8): the reason without a stack trace, for an invalid config,
 * a database or log store newer than the app or damaged, a failed restore, a missing or invalid setup password, or a
 * port it cannot listen on.
 */
export function refusalMessage(error: unknown, listen?: { host: string; port: number }): string {
  const code = (error as NodeJS.ErrnoException | null)?.code;
  if (listen && (code === 'EADDRINUSE' || code === 'EACCES' || code === 'EADDRNOTAVAIL')) {
    return `Refusing to start: cannot listen on ${listen.host}:${listen.port} (${code}).`;
  }
  const message = error instanceof Error ? error.message : String(error);
  return `Refusing to start: ${message.split('\n')[0]}`;
}

/** Prints the one SRV-8 line and exits 1. */
function refuse(error: unknown, listen?: { host: string; port: number }): never {
  console.error(refusalMessage(error, listen));
  process.exit(1);
}

/** The longest setup password, in Unicode code points as read from the environment (AUTH-5). */
export const MAX_SETUP_PASSWORD_LENGTH = 1024;

/**
 * Checks the setup password from the app's `…_SETUP_PASSWORD` variable. An empty value means "not set". While no
 * admin exists, a value longer than 1024 characters stops the server (AUTH-5, SRV-8): it could never be typed into a
 * setup request. Once the admin exists the value is only warned about (AUTH-6).
 */
export function readSetupPassword(app: string, raw: string | undefined, adminExists: boolean): { value: string | null; error: string | null } {
  const value = raw?.trim() || null;
  if (value !== null && !adminExists && [...raw!].length > MAX_SETUP_PASSWORD_LENGTH) {
    return { value, error: `${envName(app, 'SETUP_PASSWORD')} is longer than ${MAX_SETUP_PASSWORD_LENGTH} characters. Set a shorter value in .env and restart.` };
  }
  return { value, error: null };
}

export interface StartupInfo {
  /** Migrations applied to the main database while opening it. */
  migrations: OwnedMigration[];
  /** The backup made before a database from before the core was moved to it. */
  preUpgradeBackup?: string | null;
  /** Migrations applied to the log store while opening it. */
  logMigrations: Migration[];
  /** The address the server listens on. */
  address: string;
}

/** The server log entries of a start (LOG-8, AUTH-6). */
export function logStartup<Context extends CoreContext>(
  log: FastifyBaseLogger, app: AppDefinition<Context> & Pick<AppStartup<Context>, 'logWarnings'>, context: Context, info: StartupInfo,
): void {
  for (const migration of info.logMigrations) {
    log.info({ source: 'migrations', store: 'logs', version: migration.version, name: migration.name }, `Applied log store migration ${migration.name}.`);
  }
  if (info.preUpgradeBackup) {
    log.info({ source: 'migrations', store: 'database', backup: info.preUpgradeBackup },
      `The database of an earlier version was upgraded. To go back to that version, restore ${info.preUpgradeBackup} there, from the backups folder of the data directory.`);
  }
  for (const { owner, version, name } of info.migrations) {
    log.info({ source: 'migrations', store: 'database', owner, version, name }, `Applied database migration ${owner}/${name}.`);
  }

  const { config } = context;
  const configFile = config.rawText === null ? null : config.filePath;
  if (configFile === null) log.warn({ source: 'config', configFile: config.filePath }, `No configuration file at ${config.filePath}; using defaults.`);

  const setupVariable = envName(config.app, 'SETUP_PASSWORD');
  if (getAdmin(context.db)) {
    if (context.setupPassword) {
      log.warn({ source: 'config' }, `${setupVariable} is still set but is ignored because the admin account exists. Remove it from .env and restart.`);
    }
  } else if (context.setupPassword) {
    log.info({ source: 'config' }, `No admin account exists yet. Open /admin and use ${setupVariable} to create it.`);
  } else {
    log.warn({ source: 'config' }, `No admin account exists and ${setupVariable} is not set. Set it in .env and restart to create the admin account.`);
  }
  for (const method of app.members?.signInMethods ?? []) method.logWarnings?.(log, context);
  app.logWarnings?.(log, context);

  log.info({
    source: 'startup',
    version: context.version,
    schemaVersions: latestVersions(app.schema),
    logSchemaVersion: LOG_SCHEMA_VERSION,
    address: info.address,
    configFile,
    defaults: configFile === null,
  }, `${app.title} ${context.version} started on ${info.address} (${configFile === null ? 'default configuration' : `configuration from ${configFile}`}).`);
}

function appVersion(root: string): string {
  try {
    return (JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')) as { version: string }).version;
  } catch {
    return '0.0.0';
  }
}

export interface Environment {
  /** `process.env`. */
  env: NodeJS.ProcessEnv;
  /** The app's folder, with its `package.json` and `dist/`. */
  root: string;
}

async function start<Context extends CoreContext>(
  app: AppDefinition<Context> & AppStartup<Context>, { env, root }: Environment,
): Promise<void> {
  const variable = (name: string) => env[envName(app.name, name)];
  const configPath = path.resolve(variable('CONFIG_FILE') ?? 'config.yaml');
  let config: Context['config'];
  try {
    config = app.loadConfig(configPath, env, process.cwd());
  } catch (error) {
    refuse(error instanceof ConfigError ? error : new Error(`Unable to load ${configPath}: ${(error as Error).message}`));
  }
  const own = app.ownContext(env);

  // An interrupted or failed restore: checked before anything opens, or creates, the database (BAK-11).
  const unsafe = restoreRefusal(config);
  if (unsafe) refuse(unsafe);

  // A schema newer than the app (after a rollback) or a damaged file stops the server with one line (SRV-8).
  const logMigrations: Migration[] = [];
  const migrations: OwnedMigration[] = [];
  let preUpgradeBackup: string | null = null;
  let logs: LogStore;
  let db: Db;
  try {
    logs = LogStore.open(config.logDatabaseFile, (migration) => logMigrations.push(migration));
  } catch (error) {
    refuse(new Error(`the log store ${config.logDatabaseFile} cannot be opened: ${(error as Error).message}`));
  }
  const version = appVersion(root);
  try {
    db = openSqlite(config.databaseFile);
    if (earlierVersion(db) !== null && unsupportedSchema(db, app.schema) === null) {
      preUpgradeBackup = await backupBeforeUpgrade(app, { config, db, logs, version }).catch((error: unknown) => {
        throw new Error(`the backup before its upgrade failed: ${(error as Error).message}`);
      });
    }
    migrate(db, app.schema, { onApplied: (migration) => migrations.push(migration), readUpload: storedFile(config.uploadsDir) });
  } catch (error) {
    logs.close();
    refuse(new Error(`the database ${config.databaseFile} cannot be opened: ${(error as Error).message}`));
  }
  const setupPassword = readSetupPassword(app.name, variable('SETUP_PASSWORD'), getAdmin(db) !== null);
  if (setupPassword.error) refuse(setupPassword.error);
  const core: CoreContext = { config, db, logs, setupPassword: setupPassword.value, operation: new OperationLock(), version };
  // `ownContext` returns everything the app's context has besides the core's.
  const context = { ...core, ...own } as unknown as Context;

  const server = await buildApp(app, context, {
    // stdout follows server.logLevel; the server log gets info and above (LOG-5).
    logger: createLogger(logs, config.logLevel),
    staticDir: path.resolve(variable('STATIC_DIR') ?? path.join(root, 'dist')),
  });
  clearCompletedRestore(context, server.log);

  const shutdown = async (signal: string) => {
    server.log.info({ source: 'shutdown', signal }, `Shutting down (${signal}).`);
    await server.close();
    context.db.close();
    context.logs.close();
    process.exit(0);
  };
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));

  let address: string;
  try {
    address = await server.listen({ host: config.host, port: config.port });
  } catch (error) {
    refuse(error, { host: config.host, port: config.port });
  }
  logStartup(server.log, app, context, { migrations, preUpgradeBackup, logMigrations, address });
}

/** Starts the app and keeps it running until SIGTERM or SIGINT, or prints one line and exits 1. */
export function startServer<Context extends CoreContext>(app: AppDefinition<Context> & AppStartup<Context>, environment: Environment): void {
  start(app, environment).catch((error: unknown) => refuse(error));
}
