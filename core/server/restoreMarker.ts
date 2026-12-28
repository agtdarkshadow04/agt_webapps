/**
 * The restore marker, `<dataDir>/restore-failed.json` (BAK-11). It exists from before a restore touches the live data
 * until the data is complete and safely on disk, so a restore that is cut short (a crash, a power cut, `docker kill`)
 * can never be mistaken for a healthy or a new app.
 *
 * The restore, or its rollback, saves the marker's `id` in the database it completes. A marker whose `id` the database
 * holds is therefore only a leftover: the app starts and deletes it. Any other marker stops the app from starting.
 */
import { lstatSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import type { FastifyBaseLogger } from 'fastify';
import type { CoreConfig } from './config';
import type { CoreContext } from './context';
import { asOperationOwner } from './dataWrite';
import { syncDirectories, writeFileDurably } from './durable';
import { getSecret, setSecret } from './repository/secrets';
import { openSqlite } from './sqlite';
import type { Db } from './sqlite';

export interface RestoreMarker {
  id: string;
  /** File name of the automatic backup made just before the restore. */
  preRestoreBackup: string | null;
  /** Null while the restore runs; the time once its rollback has failed. */
  failedAt: string | null;
}

/** The row of `app_secrets` that holds the `id` of the last completed restore or rollback. */
const COMPLETED = 'restore_marker_id';

export const restoreMarkerPath = (dataDir: string): string => path.join(dataDir, 'restore-failed.json');

export const restoreMarkerExists = (dataDir: string): boolean =>
  lstatSync(restoreMarkerPath(dataDir), { throwIfNoEntry: false }) !== undefined;

export function writeRestoreMarker(dataDir: string, marker: RestoreMarker): void {
  writeFileDurably(restoreMarkerPath(dataDir), `${JSON.stringify(marker, null, 2)}\n`);
}

/** What the marker says, as far as it can be read. An empty object for a damaged one. */
function readMarker(dataDir: string): Partial<Record<keyof RestoreMarker, unknown>> {
  try {
    const value = JSON.parse(readFileSync(restoreMarkerPath(dataDir), 'utf8')) as unknown;
    return typeof value === 'object' && value !== null ? value : {};
  } catch {
    return {};
  }
}

/** The `id` of the marker on disk, or null if there is no marker or it has none. */
export function restoreMarkerId(dataDir: string): string | null {
  const { id } = readMarker(dataDir);
  return typeof id === 'string' && id !== '' ? id : null;
}

/** Records in the database that the restore or rollback with this marker is complete. */
export function saveRestoreMarkerId(db: Db, id: string): void {
  asOperationOwner(() => setSecret(db, COMPLETED, id));
}

/**
 * Deletes the marker, but only once the data is safely on disk: the renames of the swap, and the last commits, which
 * SQLite may otherwise lose in a power cut (WAL mode with `synchronous = NORMAL`). Throws if any of it fails.
 */
export function deleteRestoreMarker(config: CoreConfig, db: Db): void {
  syncDirectories([path.dirname(config.databaseFile), path.dirname(config.uploadsDir)]);
  const [checkpoint] = db.pragma('wal_checkpoint(TRUNCATE)') as { busy: number }[];
  if (checkpoint.busy !== 0) throw new Error('the database is not completely on disk yet');
  rmSync(restoreMarkerPath(config.dataDir), { force: true });
  syncDirectories([config.dataDir]);
}

/** Whether the database holds this `id`. Opened read-only, and never created. */
function isCompleted(databaseFile: string, id: string): boolean {
  try {
    const db = openSqlite(databaseFile, { readonly: true });
    try {
      return getSecret(db, COMPLETED) === id;
    } finally {
      db.close();
    }
  } catch {
    return false;
  }
}

/**
 * Call at startup, before anything opens the main database. Returns why the app must not start, or null. It never
 * starts on data an interrupted or failed restore left behind (SRV-8).
 */
export function restoreRefusal(config: CoreConfig): string | null {
  if (!restoreMarkerExists(config.dataDir)) return null;
  const id = restoreMarkerId(config.dataDir);
  if (id !== null && isCompleted(config.databaseFile, id)) return null;
  const { preRestoreBackup, failedAt } = readMarker(config.dataDir);
  const backup = typeof preRestoreBackup === 'string' ? `the pre-restore backup ${preRestoreBackup}` : 'the pre-restore backup';
  const reason = failedAt === null ? 'A restore was interrupted before it was complete' : 'A restore failed and its rollback failed too';
  return `${reason} (${restoreMarkerPath(config.dataDir)}). Your data is not lost: restore ${backup} by hand as described in the README `
    + '(Troubleshooting: "A restore failed and the app stays in maintenance"), then delete the marker file and start the server again.';
}

/** Call at startup once the database is open: deletes the marker a completed restore or rollback left behind. */
export function clearCompletedRestore(context: CoreContext, log: FastifyBaseLogger): void {
  const { config } = context;
  if (!restoreMarkerExists(config.dataDir)) return;
  const marker = restoreMarkerPath(config.dataDir);
  try {
    deleteRestoreMarker(config, context.db);
    log.warn({ source: 'backup' }, `The last restore ended before it could clean up. Its data is complete, so ${marker} was deleted.`);
  } catch (error) {
    log.warn({ source: 'backup' }, `The last restore ended before it could clean up. Its data is complete, but ${marker} could not be deleted (${(error as Error).message}). Delete it by hand.`);
  }
  const leftovers = [config.databaseFile, config.uploadsDir].flatMap((live) => readdirSync(path.dirname(live))
    .filter((name) => name.startsWith(`${path.basename(live)}.restore-`)).map((name) => path.join(path.dirname(live), name)));
  if (leftovers.length > 0) {
    log.warn({ source: 'backup', paths: leftovers.length }, `A restore left files behind. Delete them by hand once you have checked the data: ${leftovers.join(' ')}`);
  }
}
