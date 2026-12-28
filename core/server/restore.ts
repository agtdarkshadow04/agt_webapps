/**
 * Putting a backup in place (BAK-4), the rollback (BAK-10) and the recovery of a failed restore (BAK-11).
 * config.yaml is never written (BAK-5).
 */
import { randomUUID } from 'node:crypto';
import { cpSync, copyFileSync, existsSync, renameSync, rmSync } from 'node:fs';
import path from 'node:path';
import type { FastifyBaseLogger } from 'fastify';
import { createBackup, sessionTables, stageRestore, timestamp, uploadFileName } from './backup';
import type { BackupDefinition, RestoreReport, StagedRestore } from './backup';
import type { CoreContext } from './context';
import { asOperationOwner } from './dataWrite';
import type { RecoverySession } from './dataWrite';
import { syncDirectories, syncFile, syncTree } from './durable';
import { HttpError } from './http';
import {
  deleteRestoreMarker, restoreMarkerExists, restoreMarkerId, restoreMarkerPath, saveRestoreMarkerId, writeRestoreMarker,
} from './restoreMarker';
import type { RestoreMarker } from './restoreMarker';
import { expectedTables, latestVersions, openMigrated, schemaVersions } from './schema';
import { missingTables } from './sqlite';
import type { Db } from './sqlite';

export interface RestoreOptions {
  /** Requests of the caller's own that the drain must not wait for (the restore request itself). */
  ownActivity?: number;
  /** The restoring admin's session, kept as the recovery session if the restore fails (BAK-11). */
  session?: RecoverySession | null;
  /** Server log for what went wrong (source `backup`). */
  log?: FastifyBaseLogger;
}

interface SwapPaths { newDb: string; newUploads: string; oldDb: string; oldUploads: string }

const internal = (message: string) => new HttpError(500, 'internal', message);
/** Nothing live was touched. */
const notStarted = (warning: string | null) => internal(['The restore could not be started. Nothing was changed.', warning].filter(Boolean).join(' '));
/** The restore failed but its rollback succeeded: nothing changed (BAK-10). */
const rolledBack = (warning: string | null) => internal(['The restore failed and was rolled back. Nothing was changed.', warning].filter(Boolean).join(' '));
/** The app is left in `restore_failed` (BAK-11). */
const staysInMaintenance = () => internal('The restore failed. The app stays in maintenance.');

/**
 * Restores a backup: check it, take the `restore` lock and drain, then `applyRestore()`. From `restore_failed` this is
 * the recovery restore of BAK-11: no pre-restore backup and no rollback, because the live data is half restored.
 */
export async function restoreBackup(
  app: BackupDefinition, context: CoreContext, zipPath: string, options: RestoreOptions = {},
): Promise<RestoreReport> {
  const recovery = context.operation.state === 'restore_failed';
  const staged = await stageRestore(app, context, zipPath);
  try {
    return await context.operation.run(
      'restore',
      () => applyRestore(app, context, staged, options, recovery),
      { ownActivity: options.ownActivity, session: options.session, recovery },
    );
  } finally {
    rmSync(staged.dir, { recursive: true, force: true });
  }
}

/** The health check of BAK-4 step 5, also run after a rollback. Returns the first problem, or null. */
function dataProblem(app: BackupDefinition, db: Db, uploadsDir: string): string | null {
  const integrity = db.pragma('integrity_check', { simple: true });
  if (integrity !== 'ok') return `the integrity check failed: ${String(integrity)}`;
  if ((db.pragma('foreign_key_check') as unknown[]).length > 0) return 'there are broken references between tables';
  const versions = schemaVersions(db);
  for (const [owner, latest] of Object.entries(latestVersions(app.schema))) {
    if (versions[owner] !== latest) return `the ${owner} schema version is ${versions[owner]}, not ${latest}`;
  }
  const missing = missingTables(db, expectedTables(app.schema));
  if (missing.length > 0) return `tables are missing: ${missing.join(', ')}`;
  for (const upload of app.uploads?.stored(db) ?? []) {
    if (!existsSync(path.join(uploadsDir, uploadFileName(upload)))) return `the file of upload ${upload.id} is missing`;
  }
  return null;
}

/** Deletes the marker once the data is complete. A failure is only a warning, returned for the operator. */
function finishMarker(context: CoreContext): string | null {
  try {
    context.operation.restoreHooks.beforeMarkerDelete?.();
    deleteRestoreMarker(context.config, context.db);
    return null;
  } catch (error) {
    return `${restoreMarkerPath(context.config.dataDir)} could not be deleted (${(error as Error).message}). Delete it by hand.`;
  }
}

/** Closes the live database with everything in its main file, so that file can be moved on its own. */
function closeLiveDatabase(context: CoreContext, recovery: boolean): void {
  if (!context.db.open) return;
  try {
    // A recovery restore replaces half-restored data, which may be too damaged for this.
    if (recovery) return;
    const [checkpoint] = context.db.pragma('wal_checkpoint(TRUNCATE)') as { busy: number }[];
    if (checkpoint.busy !== 0) throw new Error('the live database is still in use');
  } finally {
    context.db.close();
  }
}

async function applyRestore(
  app: BackupDefinition, context: CoreContext, staged: StagedRestore, options: RestoreOptions, recovery: boolean,
): Promise<RestoreReport> {
  const lock = context.operation;
  const hooks = lock.restoreHooks;
  const { databaseFile, uploadsDir, dataDir } = context.config;
  // The set-aside names never collide with those of an earlier restore.
  const stamp = timestamp();
  const paths: SwapPaths = {
    newDb: `${databaseFile}.restore-new-${stamp}`,
    newUploads: `${uploadsDir}.restore-new-${stamp}`,
    oldDb: `${databaseFile}.restore-old-${stamp}`,
    oldUploads: `${uploadsDir}.restore-old-${stamp}`,
  };
  const fail = (cause: string) => {
    // Nothing to roll back to: the state stays restore_failed, with the marker and the recovery session (BAK-11).
    lock.markFailed();
    options.log?.error({ source: 'backup', preRestoreBackup: lock.preRestoreBackup }, `The recovery restore failed: ${cause}`);
    return staysInMaintenance();
  };

  // Step 3: the way back. The pre-restore backup, the new files beside the live ones, and last the marker.
  const marker: RestoreMarker = { id: randomUUID(), preRestoreBackup: null, failedAt: null };
  try {
    if (!recovery) {
      const preRestore = await createBackup(app, context, { keep: true, prefix: 'pre-restore-backup' });
      staged.report.preRestoreBackup = path.basename(preRestore.path);
      lock.preRestoreBackup = staged.report.preRestoreBackup;
    }
    marker.preRestoreBackup = lock.preRestoreBackup;
    copyFileSync(staged.databaseFile, paths.newDb);
    syncFile(paths.newDb);
    cpSync(staged.uploadsDir, paths.newUploads, { recursive: true });
    syncTree(paths.newUploads);
    syncDirectories([path.dirname(databaseFile), path.dirname(uploadsDir)]);
    // A recovery restore keeps the marker of the restore that failed.
    const existing = recovery ? restoreMarkerId(dataDir) : null;
    if (existing !== null) marker.id = existing;
    else writeRestoreMarker(dataDir, recovery ? { ...marker, failedAt: new Date().toISOString() } : marker);
  } catch (error) {
    const cause = (error as Error).message;
    rmSync(paths.newDb, { force: true });
    rmSync(paths.newUploads, { recursive: true, force: true });
    if (recovery) throw fail(cause);
    const warning = restoreMarkerExists(dataDir) ? completeUnchanged(context, marker.id) : null;
    options.log?.error({ source: 'backup', cause }, `The restore could not be started: ${cause}${warning ? ` ${warning}` : ''}`);
    throw notStarted(warning);
  }

  const setAside = { db: false, uploads: false };
  try {
    // Step 4: swap.
    closeLiveDatabase(context, recovery);
    for (const extra of ['-wal', '-shm']) rmSync(`${databaseFile}${extra}`, { force: true });
    if (existsSync(databaseFile)) { renameSync(databaseFile, paths.oldDb); setAside.db = true; }
    if (existsSync(uploadsDir)) { renameSync(uploadsDir, paths.oldUploads); setAside.uploads = true; }
    hooks.midSwap?.();
    renameSync(paths.newDb, databaseFile);
    renameSync(paths.newUploads, uploadsDir);
    // Step 5: pending migrations run on open, then the health check.
    context.db = openMigrated(databaseFile, app.schema);
    await hooks.afterSwap?.();
    const problem = dataProblem(app, context.db, uploadsDir);
    if (problem) throw new Error(`The restored data failed the health check: ${problem}.`);
    // Step 6.1: commit, in one transaction on the restored data.
    const db = context.db;
    db.transaction(() => {
      const deleteSetting = db.prepare('DELETE FROM settings WHERE key = ?');
      for (const { key } of staged.report.ignoredSettings) deleteSetting.run(key);
      // A restore signs everyone out (MEM-9).
      for (const table of sessionTables(app)) db.prepare(`DELETE FROM ${table}`).run();
      asOperationOwner(() => app.onRestore?.(db));
      saveRestoreMarkerId(db, marker.id);
      hooks.inCommit?.();
    })();
  } catch (error) {
    const cause = (error as Error).message;
    if (recovery) throw fail(cause);
    throw rolledBack(rollBack(app, context, paths, setAside, marker, options, cause));
  }

  // Step 6.2: clean up. The restored data is live and checked, so failures are warnings only.
  const warnings: string[] = [];
  const markerWarning = finishMarker(context);
  if (markerWarning) warnings.push(markerWarning);
  for (const leftover of [paths.oldDb, paths.oldUploads, paths.newDb, paths.newUploads]) {
    if (!existsSync(leftover)) continue;
    if (markerWarning) {
      // The restored data may not be completely on disk, so the previous data stays.
      warnings.push(`${leftover} was kept. Delete it by hand once you have checked the restored data.`);
      continue;
    }
    try {
      hooks.cleanup?.(leftover);
      rmSync(leftover, { recursive: true, force: true });
    } catch (error) {
      warnings.push(`${leftover} could not be deleted (${(error as Error).message}). Delete it by hand once you have checked the restored data.`);
    }
  }
  if (warnings.length > 0) {
    options.log?.warn({ source: 'backup', paths: warnings.length }, `The restore succeeded, but ${warnings.length} path(s) were left behind: ${warnings.join(' ')}`);
  }
  return { ...staged.report, warnings };
}

/** The live data is as it was before the restore: says so in the database, then deletes the marker. Returns a warning, or null. */
function completeUnchanged(context: CoreContext, id: string): string | null {
  try {
    saveRestoreMarkerId(context.db, id);
  } catch {
    // Without the id, a marker that cannot be deleted either stops the next start; the warning says to delete it.
  }
  return finishMarker(context);
}

/**
 * BAK-10: put the set-aside files back, reopen and check again. Returns a warning, or null. If that fails too, the app
 * stays in maintenance (BAK-11).
 */
function rollBack(
  app: BackupDefinition, context: CoreContext, paths: SwapPaths, setAside: { db: boolean; uploads: boolean },
  marker: RestoreMarker, options: RestoreOptions, cause: string,
): string | null {
  const lock = context.operation;
  const { databaseFile, uploadsDir, dataDir } = context.config;
  try {
    if (context.db.open) context.db.close();
    if (setAside.db) {
      for (const extra of ['', '-wal', '-shm']) rmSync(`${databaseFile}${extra}`, { force: true });
      renameSync(paths.oldDb, databaseFile);
    }
    if (setAside.uploads) {
      rmSync(uploadsDir, { recursive: true, force: true });
      renameSync(paths.oldUploads, uploadsDir);
    }
    rmSync(paths.newDb, { force: true });
    rmSync(paths.newUploads, { recursive: true, force: true });
    lock.restoreHooks.rollback?.();
    context.db = openMigrated(databaseFile, app.schema);
    const problem = dataProblem(app, context.db, uploadsDir);
    if (problem) throw new Error(`the data after the rollback failed the health check: ${problem}`);
  } catch (rollbackError) {
    const reason = (rollbackError as Error).message;
    lock.markFailed();
    try {
      writeRestoreMarker(dataDir, { ...marker, failedAt: new Date().toISOString() });
    } catch {
      // The marker written before the swap still stops the next start.
    }
    options.log?.error({ source: 'backup', preRestoreBackup: lock.preRestoreBackup, cause, rollbackError: reason },
      `The restore failed (${cause}) and so did its rollback (${reason}). The app stays in maintenance. Restore the pre-restore backup ${lock.preRestoreBackup ?? '(none)'} as described in the README (Troubleshooting).`);
    throw staysInMaintenance();
  }
  const warning = completeUnchanged(context, marker.id);
  options.log?.error({ source: 'backup', cause }, `The restore failed and was rolled back: ${cause}${warning ? ` ${warning}` : ''}`);
  return warning;
}
