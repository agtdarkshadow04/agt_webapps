import type { CoreConfig } from './config';
import type { OperationLock } from './dataWrite';
import type { LogStore } from './logs';
import type { Db } from './sqlite';

/** Mutable application state shared by all routes. An app adds its own. `db` is swapped on restore. */
export interface CoreContext {
  config: CoreConfig;
  db: Db;
  /** Server log and audit log, in their own file. Never swapped by a restore. */
  logs: LogStore;
  /** The temporary setup password from the environment; used only while no admin exists. */
  setupPassword: string | null;
  version: string;
  /** The backup/restore operation lock and data-write barrier (BAK-8). */
  operation: OperationLock;
}
