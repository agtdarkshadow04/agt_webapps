import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildApp } from './app';
import { ConfigError } from '@agt/core/server/config';
import { loadConfig } from './config';
import type { AppContext } from './context';
import { OperationLock } from '@agt/core/server/dataWrite';
import { readDiscordWebhooks } from './discord';
import { openDatabase } from './db';
import type { Migration } from '@agt/core/server/sqlite';
import { LogStore, createLogger } from '@agt/core/server/logs';
import { clearCompletedRestore, restoreRefusal } from '@agt/core/server/restoreMarker';
import { getAdmin } from '@agt/core/server/repository/admin';
import { logStartup, readSetupPassword, refusalMessage } from './startup';

function appVersion(root: string): string {
  try {
    return (JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')) as { version: string }).version;
  } catch {
    return '0.0.0';
  }
}

/** Prints the one SRV-8 line and exits 1. */
function refuse(error: unknown, listen?: { host: string; port: number }): never {
  console.error(refusalMessage(error, listen));
  process.exit(1);
}

async function main() {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const root = path.resolve(here, '..');
  const configPath = path.resolve(process.env.AGT_DISPATCH_CONFIG_FILE ?? 'config.yaml');
  let config;
  try {
    config = loadConfig(configPath);
  } catch (error) {
    refuse(error instanceof ConfigError ? error : new Error(`Unable to load ${configPath}: ${(error as Error).message}`));
  }

  // A webhook URL that is set but is not one refuses startup, naming the variable, never its value (DSC-1).
  let discordWebhooks: AppContext['discordWebhooks'];
  try {
    discordWebhooks = readDiscordWebhooks(process.env);
  } catch (error) {
    refuse(error);
  }

  // An interrupted or failed restore: checked before anything opens, or creates, the database (BAK-11).
  const unsafe = restoreRefusal(config);
  if (unsafe) refuse(unsafe);

  // A schema newer than the app (after a rollback) or a damaged file stops the server with one line (SRV-8).
  const logMigrations: Migration[] = [];
  const migrations: Migration[] = [];
  let logs: LogStore;
  let db: ReturnType<typeof openDatabase>;
  try {
    logs = LogStore.open(config.logDatabaseFile, (migration) => logMigrations.push(migration));
  } catch (error) {
    refuse(new Error(`the log store ${config.logDatabaseFile} cannot be opened: ${(error as Error).message}`));
  }
  try {
    db = openDatabase(config.databaseFile, { onMigration: (migration) => migrations.push(migration) });
  } catch (error) {
    logs.close();
    refuse(new Error(`the database ${config.databaseFile} cannot be opened: ${(error as Error).message}`));
  }
  const setupPassword = readSetupPassword(process.env.AGT_DISPATCH_SETUP_PASSWORD, getAdmin(db) !== null);
  if (setupPassword.error) refuse(setupPassword.error);
  const context: AppContext = {
    config,
    db,
    logs,
    setupPassword: setupPassword.value,
    iamApiKey: process.env.AGT_DISPATCH_IAM_API_KEY?.trim() || null,
    discordWebhooks,
    operation: new OperationLock(),
    version: appVersion(root),
  };
  // stdout follows server.logLevel; the server log gets info and above (LOG-5).
  const logger = createLogger(logs, config.logLevel);
  const app = await buildApp(context, {
    logger,
    staticDir: path.resolve(process.env.AGT_DISPATCH_STATIC_DIR ?? path.join(root, 'dist')),
  });

  clearCompletedRestore(context, app.log);

  const shutdown = async (signal: string) => {
    app.log.info({ source: 'shutdown', signal }, `Shutting down (${signal}).`);
    await app.close();
    context.db.close();
    context.logs.close();
    process.exit(0);
  };
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));

  let address: string;
  try {
    address = await app.listen({ host: config.host, port: config.port });
  } catch (error) {
    refuse(error, { host: config.host, port: config.port });
  }
  logStartup(app.log, context, { migrations, logMigrations, address });
}

main().catch((error: unknown) => refuse(error));
