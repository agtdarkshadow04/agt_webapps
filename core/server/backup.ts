/**
 * Backups (BAK-2, BAK-3): the archive, and the checks of an uploaded one. A backup is one ZIP with a consistent SQLite
 * snapshot, the uploads, the current config.yaml and a checksummed manifest. `.env` is never included. An app says
 * what its database holds in a `BackupDefinition`; `restore.ts` puts a checked backup in place.
 */
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { STORED_UPLOAD_NAME } from '../lib/uploads';
import type { CoreContext } from './context';
import { asOperationOwner } from './dataWrite';
import { syncDirectories, syncFile } from './durable';
import type { ImageLinks } from './images';
import { parseStoredHash } from './passwords';
import { getAdmin } from './repository/admin';
import { deleteUploadRows, readsUploads, storedUploads } from './repository/uploads';
import type { UploadRecord } from './repository/uploads';
import type { AppSettings } from './settings';
import { earlierVersion, expectedTables, migrate, schemaVersions, unsupportedSchema } from './schema';
import type { AppSchema, ReadUpload, SchemaVersions } from './schema';
import { missingTables, schemaVersion } from './sqlite';
import type { Db } from './sqlite';
import { openSafeZip, writeZip, ZipRejectedError } from './zip';

/** What a backup needs to know about an app. */
export interface BackupDefinition {
  /** The app's name in messages, such as "AGT Example". */
  title: string;
  schema: AppSchema;
  /** The app's settings functions, from `defineSettings()`. */
  settings: AppSettings;
  /** Rows per content table, for the restore report. */
  contentCounts: (db: Db) => Record<string, number>;
  /** Left out by an app without images. */
  images?: ImageLinks;
  /** Changes the restored data in the transaction that completes the restore, such as cancelling messages to send. */
  onRestore?: (db: Db) => void;
}

export const uploadFileName = (upload: Pick<UploadRecord, 'id' | 'extension'>): string => `${upload.id}.${upload.extension}`;

/** The uploads a database names. One from before the core had their table, backed up before its upgrade, has none. */
export const uploadsIn = (app: BackupDefinition, db: Db): UploadRecord[] =>
  (app.images && missingTables(db, ['uploads']).length === 0 ? storedUploads(db) : []);
/** Never backed up, and emptied by a restore (BAK-2, MEM-9). */
export const SESSION_TABLES = ['sessions', 'member_sessions'];

/** What making a backup needs of the context. */
export type BackupContext = Pick<CoreContext, 'config' | 'db' | 'logs' | 'version'>;

/** The manifest's `format`, and the start of a backup's file name. */
const backupFormat = (context: Pick<CoreContext, 'config'>) => `${context.config.app}-backup`;

/** Format 2 has a schema version per list of migrations; format 1, from before the core, a single one. */
export const BACKUP_FORMAT_VERSION = 2;

export interface BackupManifest {
  format: string;
  formatVersion: number;
  appVersion: string;
  /** Format 1 only. */
  schemaVersion?: number;
  /** Format 2 only. */
  schemaVersions?: SchemaVersions;
  createdAt: string;
  files: { path: string; size: number; sha256: string }[];
}

const sha256 = (data: Buffer | string) => createHash('sha256').update(data).digest('hex');

const manifestFields = (formatVersion: number) =>
  ['format', 'formatVersion', 'appVersion', formatVersion === 1 ? 'schemaVersion' : 'schemaVersions', 'createdAt', 'files'];
const FILE_FIELDS = ['path', 'size', 'sha256'];
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?Z$/;

/** A relative POSIX path: `/` separators, no leading `/`, no empty, `.` or `..` segments, no backslashes (BAK-2). */
export function isSafeArchivePath(value: string): boolean {
  if (value === '' || value.startsWith('/') || value.includes('\\') || value.includes('\0')) return false;
  return value.split('/').every((segment) => segment !== '' && segment !== '.' && segment !== '..');
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const hasExactly = (value: Record<string, unknown>, fields: string[]) =>
  Object.keys(value).length === fields.length && fields.every((field) => Object.hasOwn(value, field));

/**
 * Checks `manifest.json` against BAK-2 and BAK-7: exactly the six fields of its format with their types, a `formatVersion` this
 * app can read, and one `{ path, size, sha256 }` per file with a safe, unique path.
 */
export function parseManifest(value: unknown, app: { format: string; title: string }): BackupManifest {
  if (!isObject(value) || value.format !== app.format) {
    throw new RestoreRejectedError(`manifest.json is not an ${app.title} backup manifest.`);
  }
  if (!Number.isInteger(value.formatVersion) || (value.formatVersion as number) < 1) {
    throw new RestoreRejectedError('manifest.json has an invalid formatVersion.');
  }
  if ((value.formatVersion as number) > BACKUP_FORMAT_VERSION) {
    throw new RestoreRejectedError(`The backup format version ${String(value.formatVersion)} is newer than this application supports (${BACKUP_FORMAT_VERSION}).`);
  }
  const fields = manifestFields(value.formatVersion as number);
  if (!hasExactly(value, fields)) {
    throw new RestoreRejectedError(`manifest.json must have exactly the fields ${fields.join(', ')}.`);
  }
  if (typeof value.appVersion !== 'string' || value.appVersion === '') throw new RestoreRejectedError('manifest.json has an invalid appVersion.');
  const isVersion = (version: unknown) => Number.isInteger(version) && (version as number) >= 1;
  if (value.formatVersion === 1) {
    if (!isVersion(value.schemaVersion)) throw new RestoreRejectedError('manifest.json has an invalid schemaVersion.');
  } else if (!isObject(value.schemaVersions) || !Object.values(value.schemaVersions).every(isVersion)) {
    throw new RestoreRejectedError('manifest.json has invalid schemaVersions.');
  }
  if (typeof value.createdAt !== 'string' || !ISO_UTC.test(value.createdAt) || Number.isNaN(Date.parse(value.createdAt))) {
    throw new RestoreRejectedError('manifest.json has an invalid createdAt.');
  }
  if (!Array.isArray(value.files)) throw new RestoreRejectedError('manifest.json has no files list.');
  const paths = new Set<string>();
  for (const file of value.files as unknown[]) {
    if (!isObject(file) || !hasExactly(file, FILE_FIELDS) || typeof file.path !== 'string'
      || !Number.isSafeInteger(file.size) || (file.size as number) < 0
      || typeof file.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(file.sha256)) {
      throw new RestoreRejectedError('manifest.json has an invalid files entry.');
    }
    if (!isSafeArchivePath(file.path) || file.path === 'manifest.json') {
      throw new RestoreRejectedError(`manifest.json lists an unsafe path: ${file.path}`);
    }
    if (paths.has(file.path)) throw new RestoreRejectedError(`manifest.json lists ${file.path} twice.`);
    paths.add(file.path);
  }
  return value as unknown as BackupManifest;
}

export function timestamp(): string {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

function tempDir(context: Pick<CoreContext, 'config'>, prefix: string): string {
  mkdirSync(context.config.backupsDir, { recursive: true });
  const dir = path.join(context.config.backupsDir, `.${prefix}-${randomUUID()}`);
  mkdirSync(dir, { recursive: true });
  return dir;
}

/**
 * Removes from a backup's snapshot the upload rows whose file is missing from `uploads/` (deleted by hand, or lost),
 * with everything that points at them, so the archive stays restorable (BAK-3 refuses a row without its file). The
 * live database keeps them. Returns the stored names left out.
 */
function dropMissingUploads(app: BackupDefinition, snapshotDb: Db, uploadsDir: string): string[] {
  const { images } = app;
  if (!images) return [];
  const missing = uploadsIn(app, snapshotDb).filter((upload) => !existsSync(path.join(uploadsDir, uploadFileName(upload))));
  if (missing.length > 0) {
    const ids = missing.map((upload) => upload.id);
    asOperationOwner(() => snapshotDb.transaction(() => {
      images.unlink(snapshotDb, ids, null);
      deleteUploadRows(snapshotDb, ids);
    })());
  }
  return missing.map(uploadFileName);
}

/** Reads the files of an uploads folder, for an upgrade. */
export const storedFile = (uploadsDir: string): ReadUpload => (name) => {
  const file = path.join(uploadsDir, path.basename(name));
  return existsSync(file) ? readFileSync(file) : null;
};

/** The stored files the snapshot's upload rows name, sorted; without a snapshot to ask, all of them. */
function uploadFiles(app: BackupDefinition, snapshotDb: Db | null, uploadsDir: string): string[] {
  if (!app.images || !existsSync(uploadsDir)) return [];
  const named = snapshotDb && new Set(uploadsIn(app, snapshotDb).map(uploadFileName));
  return readdirSync(uploadsDir).filter((name) => STORED_UPLOAD_NAME.test(name) && (named?.has(name) ?? true)).sort();
}

/**
 * Creates a backup ZIP and returns its path. The caller deletes it when done
 * unless `keep` is set (automatic backups are kept). A database that still has the app's single list of migrations gets
 * a backup in the format of that time, which the version that made it can restore.
 */
export async function createBackup(
  app: BackupDefinition, context: BackupContext, options: { keep?: boolean; prefix?: string } = {},
): Promise<{ path: string; fileName: string }> {
  const workDir = tempDir(context, 'backup');
  const earlier = earlierVersion(context.db);
  try {
    const snapshot = path.join(workDir, 'database.sqlite');
    await context.db.backup(snapshot);
    const snapshotDb = new Database(snapshot);
    let uploads: string[];
    try {
      // Sessions are never backed up (BAK-2, MEM-9).
      const absent = missingTables(snapshotDb, SESSION_TABLES);
      for (const table of SESSION_TABLES) if (!absent.includes(table)) snapshotDb.prepare(`DELETE FROM ${table}`).run();
      // A database from before the app recorded uploads the way it does now: every stored file goes in.
      const readable = earlier === null || (earlier === app.schema.earlier?.migrations.at(-1)?.version && readsUploads(snapshotDb));
      const missing = readable ? dropMissingUploads(app, snapshotDb, context.config.uploadsDir) : [];
      if (missing.length > 0) {
        context.logs.writeServer({
          level: 'warn', source: 'backup', details: { missingFiles: missing.length },
          message: `${missing.length} image(s) have no stored file and were left out of the backup, with their uses: ${missing.join(' ')}`,
        });
      }
      uploads = uploadFiles(app, readable ? snapshotDb : null, context.config.uploadsDir);
      snapshotDb.pragma('journal_mode = DELETE');
      snapshotDb.exec('VACUUM');
    } finally {
      snapshotDb.close();
    }

    const files: { name: string; data?: Buffer; path?: string }[] = [];
    const manifestFiles: BackupManifest['files'] = [];
    const add = (name: string, data: Buffer) => {
      files.push({ name, data });
      manifestFiles.push({ path: name, size: data.length, sha256: sha256(data) });
    };
    add('database.sqlite', readFileSync(snapshot));
    // The files the snapshot's upload rows name; a stray file no row names stays out.
    for (const name of uploads) {
      add(`uploads/${name}`, readFileSync(path.join(context.config.uploadsDir, name)));
    }
    if (context.config.rawText !== null) add('config.yaml', Buffer.from(context.config.rawText, 'utf8'));

    const manifest: BackupManifest = {
      format: backupFormat(context),
      ...(earlier === null
        ? { formatVersion: BACKUP_FORMAT_VERSION, appVersion: context.version, schemaVersions: schemaVersions(context.db) }
        : { formatVersion: 1, appVersion: `before ${context.version}`, schemaVersion: earlier }),
      createdAt: new Date().toISOString(),
      files: manifestFiles,
    };
    files.unshift({ name: 'manifest.json', data: Buffer.from(JSON.stringify(manifest, null, 2)) });

    const fileName = `${options.prefix ?? backupFormat(context)}-${timestamp()}.zip`;
    const outputPath = path.join(options.keep ? context.config.backupsDir : workDir, fileName);
    await writeZip(outputPath, files);
    if (options.keep) {
      // A kept backup is the way back from a restore, so it has to survive a power cut.
      syncFile(outputPath);
      syncDirectories([context.config.backupsDir]);
      rmSync(workDir, { recursive: true, force: true });
    }
    return { path: outputPath, fileName };
  } catch (error) {
    rmSync(workDir, { recursive: true, force: true });
    throw error;
  }
}

/**
 * The backup download: the whole snapshot (database and uploads) is taken in the `backup` state, after the data
 * writes in progress have drained, so no write lands between the two (BAK-8, BAK-9).
 */
export function downloadBackup(app: BackupDefinition, context: CoreContext): Promise<{ path: string; fileName: string }> {
  return context.operation.run('backup', () => createBackup(app, context));
}

/**
 * The backup before a database from before the core gets separate lists of migrations: the way back to the app's
 * previous version. It replaces the one of an earlier try once it is written, so a start that keeps failing
 * doesn't fill the disk. Returns the file's name.
 */
export async function backupBeforeUpgrade(app: BackupDefinition, context: BackupContext): Promise<string> {
  const prefix = 'pre-upgrade-backup';
  const { fileName } = await createBackup(app, context, { keep: true, prefix });
  for (const name of readdirSync(context.config.backupsDir)) {
    if (name.startsWith(`${prefix}-`) && name !== fileName) rmSync(path.join(context.config.backupsDir, name));
  }
  return fileName;
}

/** Removes the temporary directory a non-kept backup was written to. */
export function discardBackup(backupPath: string): void {
  const dir = path.dirname(backupPath);
  if (path.basename(dir).startsWith('.backup-')) rmSync(dir, { recursive: true, force: true });
}

export interface RestoreReport {
  createdAt: string;
  appVersion: string;
  /** Whether the backup's database came from an older version and was brought up to date. */
  upgraded: boolean;
  /** Rows per content table. */
  counts: Record<string, number>;
  adminUsername: string | null;
  ignoredSettings: { key: string; reason: string }[];
  droppedFiles: string[];
  config: { included: boolean; applied: false; text: string | null; identical: boolean; diff: string[] };
  preRestoreBackup: string | null;
  /** Restore only: paths the operator has to delete by hand (BAK-4 step 6). Empty in a preview. */
  warnings: string[];
}

export class RestoreRejectedError extends ZipRejectedError {}

/** Line diff (LCS) used to show how a backed-up config.yaml differs from the mounted one. */
export function lineDiff(before: string, after: string): string[] {
  const a = before.split(/\r?\n/);
  const b = after.split(/\r?\n/);
  if (a.length * b.length > 4_000_000) return ['(files too large to compare)'];
  const lcs: number[][] = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }
  const out: string[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) { out.push(`  ${a[i]}`); i += 1; j += 1; }
    else if (j < b.length && (i >= a.length || lcs[i][j + 1] >= lcs[i + 1][j])) { out.push(`+ ${b[j]}`); j += 1; }
    else { out.push(`- ${a[i]}`); i += 1; }
  }
  return out;
}

export interface StagedRestore {
  dir: string;
  databaseFile: string;
  uploadsDir: string;
  report: RestoreReport;
}

/** Validates a backup archive and stages it in a temporary directory. Nothing live is touched. */
export async function stageRestore(app: BackupDefinition, context: CoreContext, zipPath: string): Promise<StagedRestore> {
  const isUpload = (name: string) => app.images !== undefined && name.startsWith('uploads/') && STORED_UPLOAD_NAME.test(name.slice('uploads/'.length));
  const zip = await openSafeZip(zipPath, app.settings.backupLimits(context));
  const dir = tempDir(context, 'restore');
  try {
    const byName = new Map(zip.entries.filter((entry) => !entry.isDirectory).map((entry) => [entry.name, entry]));
    for (const entry of zip.entries) {
      if (!isSafeArchivePath(entry.isDirectory ? entry.name.replace(/\/$/, '') : entry.name)) {
        throw new RestoreRejectedError(`The backup contains an unsafe path: ${entry.name}`);
      }
      const allowed = entry.isDirectory
        ? entry.name === 'uploads/'
        : ['manifest.json', 'database.sqlite', 'config.yaml'].includes(entry.name) || isUpload(entry.name);
      if (!allowed) throw new RestoreRejectedError(`The backup contains an unexpected path: ${entry.name}`);
    }
    const manifestEntry = byName.get('manifest.json');
    if (!manifestEntry) throw new RestoreRejectedError('The backup has no manifest.json.');
    let parsed: unknown;
    try {
      parsed = JSON.parse((await zip.read(manifestEntry, 10 * 1024 * 1024)).toString('utf8'));
    } catch {
      throw new RestoreRejectedError('manifest.json is not valid JSON.');
    }
    const manifest = parseManifest(parsed, { format: backupFormat(context), title: app.title });
    const listed = new Map(manifest.files.map((file) => [file.path, file]));
    for (const name of byName.keys()) {
      if (name !== 'manifest.json' && !listed.has(name)) throw new RestoreRejectedError(`${name} is not listed in the manifest.`);
    }
    for (const name of listed.keys()) {
      if (!byName.has(name)) throw new RestoreRejectedError(`${name} is listed in the manifest but missing from the archive.`);
    }
    if (!listed.has('database.sqlite')) throw new RestoreRejectedError('The backup has no database.sqlite.');

    const databaseFile = path.join(dir, 'database.sqlite');
    const uploadsDir = path.join(dir, 'uploads');
    mkdirSync(uploadsDir);
    const droppedFiles: string[] = [];
    const uploads = new Map<string, Buffer>();
    let configText: string | null = null;
    for (const [name, file] of listed) {
      const data = await zip.read(byName.get(name)!, name === 'database.sqlite' ? Number.POSITIVE_INFINITY : 10 * 1024 * 1024 + 1);
      if (data.length !== file.size || sha256(data) !== file.sha256) {
        throw new RestoreRejectedError(`Checksum mismatch for ${name}: the backup is corrupted or was modified.`);
      }
      if (name === 'database.sqlite') writeFileSync(databaseFile, data);
      else if (name === 'config.yaml') configText = data.toString('utf8');
      else uploads.set(name.slice('uploads/'.length), data);
    }

    let db: Db;
    try {
      db = new Database(databaseFile, { fileMustExist: true });
    } catch (error) {
      throw new RestoreRejectedError(`database.sqlite cannot be opened: ${(error as Error).message}`);
    }
    let report: RestoreReport;
    try {
      let integrity: string;
      try {
        integrity = db.pragma('integrity_check', { simple: true }) as string;
      } catch (error) {
        throw new RestoreRejectedError(`database.sqlite is not a valid SQLite database: ${(error as Error).message}`);
      }
      if (integrity !== 'ok') throw new RestoreRejectedError(`database.sqlite failed the integrity check: ${integrity}`);
      const unsupported = unsupportedSchema(db, app.schema);
      if (unsupported) throw new RestoreRejectedError(`The backup's database ${unsupported}`);
      if (schemaVersion(db) < 1) throw new RestoreRejectedError('database.sqlite does not have the expected schema.');
      db.pragma('foreign_keys = ON');
      let upgraded = earlierVersion(db) !== null;
      migrate(db, app.schema, { onApplied: () => { upgraded = true; }, readUpload: (name) => uploads.get(name) ?? null });
      const missing = missingTables(db, expectedTables(app.schema));
      if (missing.length > 0) throw new RestoreRejectedError(`database.sqlite is missing tables: ${missing.join(', ')}`);
      const foreignKeyProblems = db.pragma('foreign_key_check') as unknown[];
      if (foreignKeyProblems.length > 0) throw new RestoreRejectedError('database.sqlite has broken references between tables.');

      // Every stored upload must be in the archive, unchanged; files no row names are dropped (BAK-3).
      const stored = new Set<string>();
      for (const upload of uploadsIn(app, db)) {
        const name = uploadFileName(upload);
        const data = uploads.get(name);
        if (!data) throw new RestoreRejectedError(`uploads/${name} is missing from the backup, but the database uses it.`);
        if (data.length !== upload.sizeBytes || sha256(data) !== upload.sha256) {
          throw new RestoreRejectedError(`uploads/${name} does not match its record in the database.`);
        }
        writeFileSync(path.join(uploadsDir, name), data);
        stored.add(name);
      }
      for (const name of uploads.keys()) if (!stored.has(name)) droppedFiles.push(`uploads/${name}`);

      const ignoredSettings: RestoreReport['ignoredSettings'] = [];
      for (const { key } of db.prepare('SELECT key FROM settings').all() as { key: string }[]) {
        if (app.settings.isDefinedInConfig(context, key)) ignoredSettings.push({ key, reason: 'defined in the configuration file, which always wins' });
        else if (!app.settings.keys.includes(key)) ignoredSettings.push({ key, reason: 'not a known setting' });
      }
      // The ignored settings and the sessions are deleted when the restore commits (BAK-4 step 6.1).

      const admin = getAdmin(db);
      // A hash that fails AUTH-2 could never sign in (BAK-3).
      if (admin && parseStoredHash(admin.password_hash) === null) {
        throw new RestoreRejectedError('The backup\'s admin password hash is malformed or uses unsupported scrypt parameters.');
      }
      const currentConfig = context.config.rawText ?? '';
      report = {
        createdAt: manifest.createdAt,
        appVersion: manifest.appVersion,
        upgraded,
        counts: app.contentCounts(db),
        adminUsername: admin?.username ?? null,
        ignoredSettings,
        droppedFiles,
        config: {
          included: configText !== null,
          applied: false,
          text: configText,
          identical: configText !== null && configText === currentConfig,
          diff: configText !== null ? lineDiff(currentConfig, configText) : [],
        },
        preRestoreBackup: null,
        warnings: [],
      };
      db.pragma('journal_mode = DELETE');
    } finally {
      db.close();
    }
    return { dir, databaseFile, uploadsDir, report };
  } catch (error) {
    rmSync(dir, { recursive: true, force: true });
    throw error;
  } finally {
    zip.close();
  }
}

export async function previewRestore(app: BackupDefinition, context: CoreContext, zipPath: string): Promise<RestoreReport> {
  const staged = await stageRestore(app, context, zipPath);
  rmSync(staged.dir, { recursive: true, force: true });
  return staged.report;
}
