import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { backupBeforeUpgrade } from '../server/backup';
import type { BackupDefinition } from '../server/backup';
import { LogStore } from '../server/logs';
import { CORE_MIGRATIONS, earlierVersion, expectedTables, latestVersions, migrate, schemaVersions } from '../server/schema';
import type { AppSchema } from '../server/schema';
import { missingTables, openSqlite, runMigrations } from '../server/sqlite';
import type { Db, Migration } from '../server/sqlite';
import { openSafeZip } from '../server/zip';
import { NOTES, notesConfig } from './fixtures/notesApp';

const dir = mkdtempSync(path.join(tmpdir(), 'agt-core-schema-'));
after(() => rmSync(dir, { recursive: true, force: true }));

const step = (version: number, sql: string): Migration => ({ version, name: `000${version}_step`, sql });
/** The next version of the core. */
const NEXT = CORE_MIGRATIONS.length + 1;
const nextCore = [...CORE_MIGRATIONS, step(NEXT, 'CREATE TABLE core_later (id TEXT) STRICT')];
const APP: AppSchema = { migrations: [step(1, 'CREATE TABLE a (id TEXT) STRICT'), step(2, 'CREATE TABLE b (id TEXT) STRICT')], tables: ['a', 'b'] };
const olderApp: AppSchema = { ...APP, migrations: APP.migrations.slice(0, 1) };
const objects = (db: Db) => db.prepare("SELECT type, name, sql FROM sqlite_master ORDER BY type, name").all();
const memory = () => openSqlite(':memory:');

describe('separate lists of migrations (MIG-1)', () => {
  it('end the same whichever was updated first', () => {
    const fresh = memory();
    const applied: string[] = [];
    migrate(fresh, APP, { onApplied: ({ owner, version }) => applied.push(`${owner} ${version}`), core: nextCore });
    assert.deepEqual(applied, [...nextCore.map(({ version }) => `core ${version}`), 'app 1', 'app 2']);

    const appFirst = memory();
    migrate(appFirst, olderApp);
    migrate(appFirst, APP);
    migrate(appFirst, APP, { core: nextCore });
    const coreFirst = memory();
    migrate(coreFirst, olderApp);
    migrate(coreFirst, olderApp, { core: nextCore });
    migrate(coreFirst, APP, { core: nextCore });
    for (const db of [appFirst, coreFirst]) {
      assert.deepEqual(objects(db), objects(fresh));
      assert.deepEqual(schemaVersions(db), { core: NEXT, app: 2 });
    }
  });

  it('has one for each library with tables, which an app may start using later', () => {
    const library = { owner: 'badges', migrations: [step(1, 'CREATE TABLE badges (id TEXT) STRICT')], tables: ['badges'] };
    const withLibrary: AppSchema = { ...APP, libraries: [library] };
    const applied: string[] = [];
    const fresh = memory();
    migrate(fresh, withLibrary, { onApplied: ({ owner, version }) => applied.push(`${owner} ${version}`) });
    assert.deepEqual(applied.slice(-3), ['badges 1', 'app 1', 'app 2']);
    assert.deepEqual(missingTables(fresh, expectedTables(withLibrary)), []);
    const later = memory();
    migrate(later, APP);
    migrate(later, withLibrary);
    assert.deepEqual(objects(later), objects(fresh));
    assert.deepEqual(schemaVersions(later), latestVersions(withLibrary));
    assert.throws(() => migrate(later, APP), /does not know \(badges\)/);
  });

  it('undo a migration that fails and keep the version before it', () => {
    const db = memory();
    const broken = { ...APP, migrations: [APP.migrations[0], step(2, 'CREATE TABLE b (id TEXT); SELECT nonsense;')] };
    assert.throws(() => migrate(db, broken));
    assert.equal(schemaVersions(db).app, 1);
    assert.deepEqual(missingTables(db, APP.tables), ['b']);
    migrate(db, APP);
    assert.deepEqual(schemaVersions(db), latestVersions(APP));
  });

  it("fail when the app creates one of the core's tables", () => {
    assert.throws(() => migrate(memory(), { migrations: [step(1, 'CREATE TABLE settings (id TEXT) STRICT')], tables: [] }), /table settings already exists/);
  });

  it('refuse a database that is newer in any part (DATA-4)', () => {
    const db = memory();
    migrate(db, APP, { core: nextCore });
    assert.throws(() => migrate(db, APP), new RegExp(`^Error: Database schema version ${NEXT} is newer than this application supports \\(${NEXT - 1}\\)\\.$`));
    assert.throws(() => migrate(db, olderApp, { core: nextCore }), /schema version 2 is newer/);
    db.prepare("INSERT INTO schema_owners VALUES ('discord', 1)").run();
    assert.throws(() => migrate(db, APP, { core: nextCore }), /does not know \(discord\)/);
  });
});

describe('a database from before the core', () => {
  // The core's first migration, then the app's, in one list.
  const single = [
    step(1, CORE_MIGRATIONS[0].sql),
    ...NOTES.schema.migrations.map(({ sql }) => step(2, sql)),
    step(3, 'CREATE TABLE extra (id TEXT) STRICT'),
  ];
  const schema: AppSchema = {
    migrations: single.slice(1), tables: [...NOTES.schema.tables, 'extra'],
    earlier: { migrations: single, versions: { core: 1, app: 3 } },
  };

  it('ends like a new one, with its data, from every earlier version', () => {
    const fresh = memory();
    migrate(fresh, schema);
    for (let from = 1; from <= 3; from += 1) {
      const db = memory();
      runMigrations(db, single.slice(0, from));
      db.prepare("INSERT INTO settings VALUES ('site.title', '\"Kept\"', 'then', 'then')").run();
      assert.equal(earlierVersion(db), from);
      migrate(db, schema);
      assert.equal(earlierVersion(db), null);
      assert.deepEqual(objects(db), objects(fresh));
      assert.deepEqual(schemaVersions(db), schemaVersions(fresh));
      assert.deepEqual(db.prepare('SELECT value FROM settings').get(), { value: '"Kept"' });
      assert.throws(() => runMigrations(db, single), /newer than this application supports \(3\)/, 'the earlier version of the app refuses it');
    }
  });

  it('can have its tables replaced by the ones of the core, while others refer to them', () => {
    const people = step(2, `CREATE TABLE members (id TEXT PRIMARY KEY, nick TEXT) STRICT;
      CREATE TABLE posts (id TEXT, author TEXT REFERENCES members (id)) STRICT;`);
    const posts = 'CREATE TABLE posts (id TEXT, author TEXT REFERENCES members (id)) STRICT;';
    const withReshape = (keep: string): AppSchema => ({
      migrations: [step(1, posts)], tables: ['posts'],
      earlier: {
        migrations: [single[0], people], versions: { core: 2, app: 1 },
        reshape: `CREATE TEMP TABLE old AS SELECT * FROM members; DROP TABLE members; ${CORE_MIGRATIONS[1].sql}
          INSERT INTO members (id, auth_source, display_name, name_key, role, created_at, updated_at)
            SELECT id, 'other', nick, lower(nick), 'Writer', 'then', 'then' FROM old WHERE ${keep};
          DROP TABLE old;`,
      },
    });
    const earlier = () => {
      const db = memory();
      runMigrations(db, [single[0], people]);
      db.exec("INSERT INTO members VALUES ('1', 'Ana'); INSERT INTO posts VALUES ('p', '1')");
      return db;
    };
    const db = earlier();
    migrate(db, withReshape('true'));
    assert.deepEqual(db.prepare('SELECT display_name, role FROM members JOIN posts ON posts.author = members.id').all(), [{ display_name: 'Ana', role: 'Writer' }]);
    assert.equal(db.pragma('foreign_keys', { simple: true }), 1, 'foreign keys are checked again');

    // The same in code, for what SQL cannot do.
    const { reshape } = withReshape('true').earlier!;
    const inCode = earlier();
    migrate(inCode, { ...withReshape('true'), earlier: { ...withReshape('true').earlier!, reshape: (old) => { old.exec(reshape as string); } } });
    assert.deepEqual(inCode.prepare('SELECT * FROM members').all(), db.prepare('SELECT * FROM members').all());
    assert.deepEqual(schemaVersions(inCode), schemaVersions(db));

    // An image's bytes say what the old tables did not. Nobody may forget to pass them.
    const read: (string | undefined)[] = [];
    const reading: AppSchema = {
      ...withReshape('true'),
      earlier: { ...withReshape('true').earlier!, reshape: (old, readUpload) => { read.push(readUpload('a.png')?.toString()); old.exec(reshape as string); } },
    };
    assert.throws(() => migrate(earlier(), reading), /pass `readUpload`/);
    migrate(earlier(), reading, { readUpload: (name) => Buffer.from(`bytes of ${name}`) });
    assert.deepEqual(read, ['bytes of a.png']);

    const broken = earlier();
    assert.throws(() => migrate(broken, withReshape('false')), /left 1 broken reference\(s\), the first in posts\. Nothing was changed\./);
    assert.deepEqual(broken.prepare('SELECT * FROM members').all(), [{ id: '1', nick: 'Ana' }]);
    assert.equal(earlierVersion(broken), 2);
    assert.equal(broken.pragma('foreign_keys', { simple: true }), 1);
  });

  it('is refused when it is newer than the last single list, or the app never had one', () => {
    const db = memory();
    db.pragma('user_version = 4');
    assert.throws(() => migrate(db, schema), /schema version 4 is newer than this application supports \(3\)/);
    assert.throws(() => migrate(db, APP), /schema version 4 is newer/);
    assert.deepEqual(missingTables(db, expectedTables(schema)), expectedTables(schema), 'nothing was changed');
  });

  it('gets one backup its own version can restore, however often the start is tried', async () => {
    const app: BackupDefinition = { ...NOTES, schema };
    // Neither version has the core's member tables, whose sessions a backup leaves out.
    for (const [from, table] of [[2, 'uploads'], [3, 'uploads'], [3, 'images']] as const) {
      const config = notesConfig(path.join(dir, `from-${from}-${table}`));
      const db = openSqlite(config.databaseFile);
      runMigrations(db, single.slice(0, from));
      db.prepare("INSERT INTO sessions VALUES ('hash', 'then', 'later')").run();
      // A table of the app's own, without the core's columns or its name: every stored file goes in.
      db.exec(`CREATE TABLE ${table} (id TEXT, size INTEGER); INSERT INTO ${table} VALUES ('one', 3)`);
      const upload = '3f2b8c1e-9d4a-4f6b-8a2c-1e5d7f9b0a3c.png';
      mkdirSync(config.uploadsDir, { recursive: true });
      writeFileSync(path.join(config.uploadsDir, upload), 'map');
      const logs = LogStore.open(config.logDatabaseFile);
      try {
        await backupBeforeUpgrade(app, { config, db, logs, version: '2.0.0' });
        const name = await backupBeforeUpgrade(app, { config, db, logs, version: '2.0.0' });
        assert.match(name, /^pre-upgrade-backup-.*\.zip$/);
        assert.deepEqual(readdirSync(config.backupsDir), [name]);
        assert.equal(earlierVersion(db), from, 'the database is unchanged');
        const zip = await openSafeZip(path.join(config.backupsDir, name), { maxEntries: 100, maxUncompressedBytes: 1e8 });
        const manifest = JSON.parse((await zip.read(zip.entries.find((entry) => entry.name === 'manifest.json')!, 1e6)).toString());
        zip.close();
        assert.deepEqual(Object.keys(manifest), ['format', 'formatVersion', 'appVersion', 'schemaVersion', 'createdAt', 'files']);
        assert.equal(manifest.formatVersion, 1);
        assert.equal(manifest.schemaVersion, from);
        assert.ok(manifest.files.some((file: { path: string }) => file.path === `uploads/${upload}`));
      } finally {
        db.close();
        logs.close();
      }
    }
  });
});
