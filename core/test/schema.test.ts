import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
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
const core2 = [...CORE_MIGRATIONS, step(2, 'CREATE TABLE core_later (id TEXT) STRICT')];
const APP: AppSchema = { migrations: [step(1, 'CREATE TABLE a (id TEXT) STRICT'), step(2, 'CREATE TABLE b (id TEXT) STRICT')], tables: ['a', 'b'] };
const olderApp: AppSchema = { ...APP, migrations: APP.migrations.slice(0, 1) };
const objects = (db: Db) => db.prepare("SELECT type, name, sql FROM sqlite_master ORDER BY type, name").all();
const memory = () => openSqlite(':memory:');

describe('separate lists of migrations (MIG-1)', () => {
  it('end the same whichever was updated first', () => {
    const fresh = memory();
    const applied: string[] = [];
    migrate(fresh, APP, ({ owner, version }) => applied.push(`${owner} ${version}`), core2);
    assert.deepEqual(applied, ['core 1', 'core 2', 'app 1', 'app 2']);

    const appFirst = memory();
    migrate(appFirst, olderApp);
    migrate(appFirst, APP);
    migrate(appFirst, APP, undefined, core2);
    const coreFirst = memory();
    migrate(coreFirst, olderApp);
    migrate(coreFirst, olderApp, undefined, core2);
    migrate(coreFirst, APP, undefined, core2);
    for (const db of [appFirst, coreFirst]) {
      assert.deepEqual(objects(db), objects(fresh));
      assert.deepEqual(schemaVersions(db), { core: 2, app: 2 });
    }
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
    migrate(db, APP, undefined, core2);
    assert.throws(() => migrate(db, APP), /^Error: Database schema version 2 is newer than this application supports \(1\)\.$/);
    assert.throws(() => migrate(db, olderApp, undefined, core2), /schema version 2 is newer/);
    db.prepare("INSERT INTO schema_owners VALUES ('discord', 1)").run();
    assert.throws(() => migrate(db, APP, undefined, core2), /does not know \(discord\)/);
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

  it('is refused when it is newer than the last single list, or the app never had one', () => {
    const db = memory();
    db.pragma('user_version = 4');
    assert.throws(() => migrate(db, schema), /schema version 4 is newer than this application supports \(3\)/);
    assert.throws(() => migrate(db, APP), /schema version 4 is newer/);
    assert.deepEqual(missingTables(db, expectedTables(schema)), expectedTables(schema), 'nothing was changed');
  });

  it('gets one backup its own version can restore, however often the start is tried', async () => {
    const app: BackupDefinition = { ...NOTES, schema, sessionTables: ['extra'] };
    // At version 2 the table `extra` does not exist yet, at version 3 it does.
    for (const from of [2, 3]) {
      const config = notesConfig(path.join(dir, `from-${from}`));
      const db = openSqlite(config.databaseFile);
      runMigrations(db, single.slice(0, from));
      db.prepare("INSERT INTO sessions VALUES ('hash', 'then', 'later')").run();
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
      } finally {
        db.close();
        logs.close();
      }
    }
  });
});
