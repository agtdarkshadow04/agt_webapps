/**
 * The schema of an app's database (DATA-3, MIG-1). The core, each library with tables and the app have their own
 * numbered list of migrations, so a new one in either never takes a number of the other. The table `schema_owners`
 * records how far each list has run. The core's list always runs first, then the libraries', then the app's.
 *
 * A list changes only its own tables, so the order in which they were updated never matters. Two lists
 * that create a table of the same name fail on a new database, and so in every test.
 */
import coreTables from './migrations/core/0001_initial.sql';
import memberTables from './migrations/core/0002_members.sql';
import imageTables from './migrations/core/0003_images.sql';
import draftTables from './migrations/core/0004_drafts.sql';
import { applyMigration, checkReferences, openSqlite, runMigrations, schemaVersion, withoutForeignKeys } from './sqlite';
import type { Db, Migration } from './sqlite';

/** The tables of a library, such as AGT sign-in, that an app uses. */
export interface LibrarySchema {
  /** The library's folder name, by which `schema_owners` knows its list. Never `core` or `app`. */
  owner: string;
  /** Its own list. Never edit or renumber a released migration; add a new one. */
  migrations: Migration[];
  tables: string[];
}

export interface AppSchema {
  /** The app's own list. Never edit or renumber a released migration; add a new one. */
  migrations: Migration[];
  /** Every table of the app in a complete database. */
  tables: string[];
  /** The libraries with tables that the app uses. */
  libraries?: LibrarySchema[];
  /** For an app that had one list for everything, from before the core. */
  earlier?: {
    /** That list, unchanged: an older database runs the rest of it before it gets separate lists. */
    migrations: Migration[];
    /** How far the separate lists count as run after it. */
    versions: SchemaVersions;
    /**
     * Moves the data of that list's last version into the tables the separate lists would have made. It runs once,
     * after the list, with foreign keys off, so it can put another table in the place of one that others refer to.
     * SQL, or a function where SQL is not enough. `readUpload` is for what the old tables do not say about an image.
     */
    reshape?: string | ((db: Db, readUpload: ReadUpload) => void);
  };
}

/** The bytes of a stored upload by its file name, or null when there is no such file. */
export type ReadUpload = (fileName: string) => Buffer | null;

/** The last migration that ran, per list. */
export type SchemaVersions = Record<string, number>;

export interface OwnedMigration extends Migration { owner: string }
/** Called for every migration applied, so the server log can record it. */
export type OnOwnedMigration = (migration: OwnedMigration) => void;

/** The core's own migrations. Never edit a released one; add a new one. */
export const CORE_MIGRATIONS: Migration[] = [
  { version: 1, name: '0001_initial', sql: coreTables },
  { version: 2, name: '0002_members', sql: memberTables },
  { version: 3, name: '0003_images', sql: imageTables },
  { version: 4, name: '0004_drafts', sql: draftTables },
];
const CORE_TABLES = ['schema_owners', 'settings', 'admin', 'sessions', 'app_secrets', 'members', 'member_sessions', 'uploads', 'upload_uses', 'drafts'];

/** `user_version` of a database with `schema_owners`: above every number an app used before, so an older app refuses it. */
const SEPARATE_LISTS = 1_000_000;

const last = (migrations: Migration[]): number => migrations[migrations.length - 1]?.version ?? 0;
const lists = (app: AppSchema, core: Migration[]): [string, Migration[]][] => [
  ['core', core],
  ...(app.libraries ?? []).map(({ owner, migrations }): [string, Migration[]] => [owner, migrations]),
  ['app', app.migrations],
];

export const expectedTables = (app: AppSchema): string[] =>
  [...CORE_TABLES, ...(app.libraries ?? []).flatMap(({ tables }) => tables), ...app.tables];

export const latestVersions = (app: AppSchema): SchemaVersions =>
  Object.fromEntries(lists(app, CORE_MIGRATIONS).map(([owner, migrations]) => [owner, last(migrations)]));

const hasSeparateLists = (db: Db): boolean =>
  db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'schema_owners'").get() !== undefined;

/** How far each list has run. Empty for a new database and for one that still has a single list. */
export function schemaVersions(db: Db): SchemaVersions {
  if (!hasSeparateLists(db)) return {};
  const rows = db.prepare('SELECT owner, version FROM schema_owners ORDER BY rowid').all() as { owner: string; version: number }[];
  return Object.fromEntries(rows.map(({ owner, version }) => [owner, version]));
}

/** The version of a database that still has the app's single list, or null. */
export function earlierVersion(db: Db): number | null {
  const version = schemaVersion(db);
  return version > 0 && !hasSeparateLists(db) ? version : null;
}

/** Why this app cannot use the database, or null (DATA-4). */
export function unsupportedSchema(db: Db, app: AppSchema, core = CORE_MIGRATIONS): string | null {
  const newer = (version: number, supported: number) => `schema version ${version} is newer than this application supports (${supported}).`;
  const earlier = earlierVersion(db);
  if (earlier !== null) {
    const supported = last(app.earlier?.migrations ?? []);
    return earlier > supported ? newer(earlier, supported) : null;
  }
  if (schemaVersion(db) > SEPARATE_LISTS) return newer(schemaVersion(db), SEPARATE_LISTS);
  const known = new Map(lists(app, core));
  for (const [owner, version] of Object.entries(schemaVersions(db))) {
    const migrations = known.get(owner);
    if (!migrations) return `schema has a part this application does not know (${owner}).`;
    if (version > last(migrations)) return newer(version, last(migrations));
  }
  return null;
}

export interface MigrateOptions {
  onApplied?: OnOwnedMigration;
  /** Where the stored files are that belong to the database. */
  readUpload?: ReadUpload;
  /** The tests' own list of the core. */
  core?: Migration[];
}

/** Taking every image for lost would drop it, so an upgrade that asks for one has to be told where they are. */
const noUploads: ReadUpload = () => {
  throw new Error('The upgrade needs the stored images: pass `readUpload`.');
};

/** Runs what is pending of each list, every migration in its own transaction with its number. */
export function migrate(db: Db, app: AppSchema, { onApplied, readUpload = noUploads, core = CORE_MIGRATIONS }: MigrateOptions = {}): void {
  const unsupported = unsupportedSchema(db, app, core);
  if (unsupported) throw new Error(`Database ${unsupported}`);
  if (!hasSeparateLists(db)) {
    const earlier = earlierVersion(db) === null ? undefined : app.earlier!;
    if (earlier) runMigrations(db, earlier.migrations, (migration) => onApplied?.({ ...migration, owner: 'app' }));
    const separate = db.transaction(() => {
      if (earlier?.reshape) {
        if (typeof earlier.reshape === 'string') db.exec(earlier.reshape);
        else earlier.reshape(db, readUpload);
        checkReferences(db);
      }
      db.exec('CREATE TABLE schema_owners (owner TEXT PRIMARY KEY NOT NULL, version INTEGER NOT NULL) STRICT');
      for (const [owner] of lists(app, core)) setVersion(db, owner, earlier?.versions[owner] ?? 0);
      db.pragma(`user_version = ${SEPARATE_LISTS}`);
    });
    withoutForeignKeys(db, separate);
  }
  const reached = schemaVersions(db);
  for (const [owner, migrations] of lists(app, core)) {
    for (const migration of migrations) {
      if (migration.version <= (reached[owner] ?? 0)) continue;
      applyMigration(db, migration, () => setVersion(db, owner, migration.version));
      onApplied?.({ ...migration, owner });
    }
  }
}

function setVersion(db: Db, owner: string, version: number): void {
  db.prepare('INSERT INTO schema_owners (owner, version) VALUES (?, ?) ON CONFLICT (owner) DO UPDATE SET version = excluded.version')
    .run(owner, version);
}

/** Opens an app's database and runs its pending migrations. */
export function openMigrated(file: string, app: AppSchema, options?: MigrateOptions): Db {
  const db = openSqlite(file);
  try {
    migrate(db, app, options);
  } catch (error) {
    db.close();
    throw error;
  }
  return db;
}
