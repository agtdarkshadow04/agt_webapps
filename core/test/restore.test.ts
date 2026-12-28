import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import Database from 'better-sqlite3';
import { build } from 'esbuild';
import { createBackup, previewRestore } from '../server/backup';
import type { CoreContext } from '../server/context';
import type { RestoreTestHooks } from '../server/dataWrite';
import { HttpError } from '../server/http';
import { restoreBackup } from '../server/restore';
import { clearCompletedRestore, restoreMarkerExists, restoreMarkerPath, restoreRefusal } from '../server/restoreMarker';
import { NOTES, addNote, closeNotes, memoryLog, notes, notesConfig, openNotes } from './fixtures/notesApp';

const root = mkdtempSync(path.join(tmpdir(), 'agt-core-restore-'));
const contexts: CoreContext[] = [];
after(() => {
  for (const context of contexts) closeNotes(context);
  rmSync(root, { recursive: true, force: true });
});

/** An app with a backup that holds one note, and a second note written since. */
async function example() {
  const dir = mkdtempSync(path.join(root, 'app-'));
  const context = openNotes(dir);
  const file = addNote(context, 'In the backup');
  const { path: zip } = await createBackup(NOTES, context, { keep: true, prefix: 'test' });
  addNote(context, 'After the backup');
  return { dir, context, zip, file };
}
async function running() {
  const app = await example();
  contexts.push(app.context);
  return app;
}
const marker = (context: CoreContext) => JSON.parse(readFileSync(restoreMarkerPath(context.config.dataDir), 'utf8')) as Record<string, unknown>;
const leftovers = (dir: string) => readdirSync(notesConfig(dir).dataDir).filter((name) => /\.restore-(old|new)-/.test(name));
const refused = (message: RegExp) => (error: unknown) => error instanceof HttpError && error.statusCode === 500 && message.test(error.message);
const BOTH = ['In the backup', 'After the backup'];

describe('restoring a backup (BAK-4)', () => {
  it('previews without changing anything, then replaces the data and leaves no marker behind', async () => {
    const { dir, context, zip, file } = await running();
    assert.deepEqual((await previewRestore(NOTES, context, zip)).counts, { notes: 1 });
    assert.deepEqual(notes(context), BOTH);

    let during: Record<string, unknown> = {};
    context.operation.restoreHooks.midSwap = () => { during = marker(context); };
    const report = await restoreBackup(NOTES, context, zip);
    assert.deepEqual(report.warnings, []);
    assert.equal(during.failedAt, null);
    assert.equal(during.preRestoreBackup, report.preRestoreBackup, 'the marker names the way back while the files move');
    assert.deepEqual(notes(context), ['In the backup']);
    assert.deepEqual(readdirSync(context.config.uploadsDir), [file]);
    assert.deepEqual(leftovers(dir), []);
    assert.equal(restoreMarkerExists(context.config.dataDir), false);
    assert.equal(context.operation.state, 'idle');
  });

  it("refuses another app's backup", async () => {
    const { context, zip } = await running();
    const other = { ...context, config: { ...context.config, app: 'agt-other' } };
    await assert.rejects(previewRestore({ ...NOTES, title: 'AGT Other' }, other, zip), /manifest\.json is not an AGT Other backup manifest\./);
  });

  it('leaves an upload without its file out of a backup, and says so', async () => {
    const { context, file } = await running();
    rmSync(path.join(context.config.uploadsDir, file));
    const { path: zip } = await createBackup(NOTES, context, { keep: true, prefix: 'partial' });
    assert.ok(context.logs.listServer({ source: 'backup' }, 10).items.some((entry) => entry.message.includes(file)));
    await restoreBackup(NOTES, context, zip);
    assert.deepEqual(notes(context), BOTH);
    assert.equal(readdirSync(context.config.uploadsDir).length, 1);
  });
});

describe('the restore marker (BAK-11)', () => {
  it('stops the restore before anything changes when it cannot be written', async () => {
    const { dir, context, zip } = await running();
    // A directory in the way of the temporary file.
    mkdirSync(`${restoreMarkerPath(context.config.dataDir)}.tmp`);
    const { lines, log } = memoryLog();
    await assert.rejects(restoreBackup(NOTES, context, zip, { log }), refused(/^The restore could not be started\. Nothing was changed\.$/));
    assert.match(lines.join('\n'), /^error: The restore could not be started: EISDIR/);
    assert.equal(context.operation.state, 'idle');
    assert.deepEqual(leftovers(dir), []);
    addNote(context, 'Still works');
    assert.deepEqual(notes(context), [...BOTH, 'Still works']);
  });

  it('is gone after a rollback', async () => {
    const { dir, context, zip } = await running();
    context.operation.restoreHooks.midSwap = () => { throw new Error('Simulated failure'); };
    await assert.rejects(restoreBackup(NOTES, context, zip), refused(/^The restore failed and was rolled back\. Nothing was changed\.$/));
    assert.deepEqual(notes(context), BOTH);
    assert.equal(restoreMarkerExists(context.config.dataDir), false);
    assert.deepEqual(leftovers(dir), []);
  });

  it('is gone after a rollback even when its id cannot be saved', async () => {
    const { context, zip } = await running();
    context.db.exec("CREATE TRIGGER full BEFORE INSERT ON app_secrets BEGIN SELECT RAISE(ABORT, 'full'); END");
    context.operation.restoreHooks.midSwap = () => { throw new Error('Simulated failure'); };
    await assert.rejects(restoreBackup(NOTES, context, zip), refused(/rolled back/));
    assert.equal(context.operation.state, 'idle');
    assert.equal(restoreMarkerExists(context.config.dataDir), false);
  });

  it('stays, with the previous data, while the restored data is not completely on disk', async () => {
    const { dir, context, zip } = await example();
    // Another connection that is reading keeps SQLite from finishing its checkpoint.
    let reader: Database.Database | undefined;
    context.operation.restoreHooks.beforeMarkerDelete = () => {
      context.db.pragma('busy_timeout = 50');
      reader = new Database(context.config.databaseFile, { readonly: true });
      reader.exec('BEGIN');
      reader.prepare('SELECT count(*) FROM notes').get();
      context.db.prepare("INSERT INTO notes (text) VALUES ('Written meanwhile')").run();
    };
    const { lines, log } = memoryLog();
    const report = await restoreBackup(NOTES, context, zip, { log });
    assert.match(report.warnings[0], /restore-failed\.json could not be deleted \(the database is not completely on disk yet\)\. Delete it by hand\./);
    assert.equal(report.warnings.filter((warning) => /restore-old-.* was kept\./.test(warning)).length, 2);
    assert.match(lines.join('\n'), /^warn: The restore succeeded, but 3 path\(s\) were left behind/);
    assert.equal(leftovers(dir).length, 2);
    assert.equal(context.operation.state, 'idle');
    reader!.close();
    closeNotes(context);

    // The next start knows the restore was complete, keeps later edits, and tidies up.
    assert.equal(restoreRefusal(notesConfig(dir)), null);
    const next = openNotes(dir);
    contexts.push(next);
    const started = memoryLog();
    clearCompletedRestore(next, started.log);
    assert.equal(restoreMarkerExists(next.config.dataDir), false);
    assert.match(started.lines[0], /^warn: The last restore ended before it could clean up\. Its data is complete, so .* was deleted\.$/);
    assert.match(started.lines[1], /^warn: A restore left files behind\..*sqlite\.restore-old-.*uploads\.restore-old-/);
    assert.deepEqual(notes(next), ['In the backup', 'Written meanwhile']);
  });

  it('that cannot be deleted never blocks a start: the data is complete, after a restore and after a rollback', async () => {
    for (const rollback of [false, true]) {
      const { dir, context, zip } = await example();
      context.operation.restoreHooks.beforeMarkerDelete = () => { throw new Error('Simulated permission error'); };
      if (rollback) {
        context.operation.restoreHooks.midSwap = () => { throw new Error('Simulated failure'); };
        await assert.rejects(restoreBackup(NOTES, context, zip), refused(/Nothing was changed\. .*restore-failed\.json could not be deleted .* Delete it by hand\.$/));
      } else {
        await restoreBackup(NOTES, context, zip);
      }
      addNote(context, 'A later edit');
      closeNotes(context);

      assert.equal(restoreRefusal(notesConfig(dir)), null);
      const next = openNotes(dir);
      contexts.push(next);
      assert.deepEqual(notes(next), [...(rollback ? BOTH : ['In the backup']), 'A later edit']);
      // Startup cannot delete it either: the app starts all the same.
      const reader = new Database(next.config.databaseFile, { readonly: true });
      reader.exec('BEGIN');
      reader.prepare('SELECT count(*) FROM notes').get();
      addNote(next, 'Later still');
      next.db.pragma('busy_timeout = 50');
      const { lines, log } = memoryLog();
      clearCompletedRestore(next, log);
      reader.close();
      assert.match(lines[0], /could not be deleted \(the database is not completely on disk yet\)\. Delete it by hand\./);
      assert.equal(restoreMarkerExists(next.config.dataDir), true);
    }
  });

  it('records a failed rollback, and a recovery restore keeps and then removes it', async () => {
    const { dir, context, zip } = await running();
    const hooks: RestoreTestHooks = {
      afterSwap: () => { throw new Error('Simulated failure'); }, rollback: () => { throw new Error('Simulated rollback failure'); },
    };
    context.operation.restoreHooks = hooks;
    await assert.rejects(restoreBackup(NOTES, context, zip), refused(/stays in maintenance/));
    const failed = marker(context);
    assert.ok(Date.parse(String(failed.failedAt)));
    assert.match(restoreRefusal(notesConfig(dir))!, /^A restore failed and its rollback failed too/);

    await assert.rejects(restoreBackup(NOTES, context, zip), refused(/stays in maintenance/));
    assert.deepEqual(marker(context), failed);
    context.operation.restoreHooks = {};
    await restoreBackup(NOTES, context, zip);
    assert.equal(context.operation.state, 'idle');
    assert.equal(restoreMarkerExists(context.config.dataDir), false);
    assert.deepEqual(notes(context), ['In the backup']);
  });

  it('refuses a start for a marker without an id, a damaged one, and an unknown id', async () => {
    const { context } = await running();
    const file = restoreMarkerPath(context.config.dataDir);
    for (const [content, reason] of [
      ['{ "preRestoreBackup": "old.zip", "failedAt": "2026-11-10T06:30:59.123Z" }', /rollback failed too .*the pre-restore backup old\.zip by hand/],
      ['{ "id": "unknown", "preRestoreBackup": "old.zip", "failedAt": null }', /^A restore was interrupted before it was complete .*old\.zip/],
      ['{ "id":', /restore the pre-restore backup by hand/],
      ['', /restore the pre-restore backup by hand/],
    ] as const) {
      writeFileSync(file, content);
      assert.match(restoreRefusal(context.config)!, reason);
    }
    rmSync(file);
    assert.equal(restoreRefusal(context.config), null);
  });
});

describe('a restore whose process is killed (BAK-11)', () => {
  const script = path.resolve('.test-build/killedRestore.mjs');
  before(async () => {
    await build({
      entryPoints: ['test/fixtures/killedRestore.ts'], bundle: true, platform: 'node', target: 'node26', format: 'esm',
      packages: 'external', loader: { '.sql': 'text' }, outfile: script, logLevel: 'silent',
    });
  });

  async function killedAt(point: keyof RestoreTestHooks) {
    const { dir, context, zip } = await example();
    closeNotes(context);
    const result = spawnSync(process.execPath, [script, dir, zip, point], { encoding: 'utf8' });
    assert.equal(result.signal, 'SIGKILL', result.stderr);
    return dir;
  }

  for (const point of ['midSwap', 'afterSwap', 'inCommit', 'rollback'] as const) {
    it(`refuses the next start and names the way back when killed at ${point}`, async () => {
      const dir = await killedAt(point);
      const config = notesConfig(dir);
      const files = readdirSync(config.dataDir).sort();
      const refusal = restoreRefusal(config);
      assert.match(refusal!, /^A restore was interrupted before it was complete .*Your data is not lost/);
      const [backup] = /pre-restore-backup-\S+\.zip/.exec(refusal!)!;
      assert.ok(existsSync(path.join(config.backupsDir, backup)));
      if (point === 'midSwap') {
        assert.equal(existsSync(config.databaseFile), false, 'no database is created');
        assert.deepEqual(readdirSync(config.dataDir).sort(), files);
      }
      // The backup it names holds everything there was.
      const other = openNotes(mkdtempSync(path.join(root, 'recovered-')));
      contexts.push(other);
      await restoreBackup(NOTES, other, path.join(config.backupsDir, backup));
      assert.deepEqual(notes(other), BOTH);
    });
  }

  it('starts with the restored data when killed after the restore was complete', async () => {
    const dir = await killedAt('beforeMarkerDelete');
    assert.equal(restoreMarkerExists(notesConfig(dir).dataDir), true);
    assert.equal(restoreRefusal(notesConfig(dir)), null);
    const context = openNotes(dir);
    contexts.push(context);
    clearCompletedRestore(context, memoryLog().log);
    assert.equal(restoreMarkerExists(context.config.dataDir), false);
    assert.deepEqual(notes(context), ['In the backup']);
  });
});
