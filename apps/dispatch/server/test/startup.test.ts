import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import Database from 'better-sqlite3';
import { build } from 'esbuild';
import { latestVersions, schemaVersions } from '@agt/core/server/schema';
import { SCHEMA, openDatabase } from '../db';
import { LOG_SCHEMA_VERSION } from '@agt/core/server/logs';
import { restoreMarkerPath, saveRestoreMarkerId, writeRestoreMarker } from '@agt/core/server/restoreMarker';

// SRV-8: the server refuses to start with exit code 1 and one clear line, never a stack trace.

describe('the server process (SRV-8)', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'dispatch-startup-'));
  // Inside the repository, so the bundle resolves its external packages from node_modules.
  const entry = path.resolve('.test-build/startup/server.mjs');

  after(() => rmSync(dir, { recursive: true, force: true }));

  before(async () => {
    await build({
      entryPoints: ['server/index.ts'], bundle: true, platform: 'node', target: 'node26', format: 'esm',
      alias: { '@agt/core': '../../core', '@agt/agt-sign-in': '../../libraries/agt-sign-in', '@agt/discord': '../../libraries/discord', '@agt/markdown-editor': '../../libraries/markdown-editor' },
      packages: 'external', loader: { '.sql': 'text' }, outfile: entry, logLevel: 'silent',
    });
  });

  /** Starts the bundled server with its own data directory and config, and resolves with its exit code and output. */
  function start(name: string, config: string): Promise<{ code: number | null; stdout: string; stderr: string }> {
    const dataDir = path.join(dir, name);
    const configFile = path.join(dir, `${name}.yaml`);
    writeFileSync(configFile, `storage:\n  dataDir: ${JSON.stringify(dataDir)}\n${config}`);
    return new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [entry], {
        cwd: process.cwd(),
        env: { PATH: process.env.PATH, AGT_DISPATCH_CONFIG_FILE: configFile, AGT_DISPATCH_SETUP_PASSWORD: 'startup-test-setup-password' },
      });
      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (chunk: Buffer) => { stdout += String(chunk); });
      child.stderr.on('data', (chunk: Buffer) => { stderr += String(chunk); });
      const timer = setTimeout(() => { child.kill(); reject(new Error(`the server did not exit: ${stdout}${stderr}`)); }, 15_000);
      child.on('exit', (code) => { clearTimeout(timer); resolve({ code, stdout, stderr }); });
    });
  }

  function assertRefused(result: { code: number | null; stderr: string }, reason: RegExp) {
    assert.equal(result.code, 1);
    const lines = result.stderr.trim().split('\n');
    assert.equal(lines.length, 1, `one line only: ${result.stderr}`);
    assert.match(lines[0], /^Refusing to start: /);
    assert.match(lines[0], reason);
  }

  it('refuses a database schema newer than the app supports', async () => {
    const dataDir = path.join(dir, 'newer');
    mkdirSync(dataDir, { recursive: true });
    const db = openDatabase(path.join(dataDir, 'agt-dispatch.sqlite'));
    db.prepare("UPDATE schema_owners SET version = version + 1 WHERE owner = 'app'").run();
    db.close();
    assertRefused(await start('newer', ''), /newer than this application supports/);
  });

  it('makes one backup before it upgrades a 1.x database', async () => {
    const dataDir = path.join(dir, 'upgrade');
    mkdirSync(dataDir, { recursive: true });
    const file = path.join(dataDir, 'agt-dispatch.sqlite');
    const old = new Database(file);
    for (const migration of SCHEMA.earlier!.migrations) old.exec(migration.sql);
    old.pragma('user_version = 7');
    old.close();
    const blocker = createServer();
    await new Promise<void>((resolve) => blocker.listen(0, '127.0.0.1', resolve));
    const { port } = blocker.address() as AddressInfo;
    try {
      // The first start upgrades the database; the second finds nothing to do.
      for (let run = 0; run < 2; run += 1) assertRefused(await start('upgrade', `server:\n  host: 127.0.0.1\n  port: ${port}\n`), /cannot listen on/);
    } finally {
      blocker.close();
    }
    const backups = readdirSync(path.join(dataDir, 'backups'));
    assert.equal(backups.length, 1);
    assert.match(backups[0], /^pre-upgrade-backup-.*\.zip$/);
    const db = new Database(file, { readonly: true });
    assert.deepEqual(schemaVersions(db), latestVersions(SCHEMA));
    db.close();
  });

  it('refuses a log store schema newer than the app supports', async () => {
    const dataDir = path.join(dir, 'newer-logs');
    mkdirSync(dataDir, { recursive: true });
    const db = new Database(path.join(dataDir, 'logs.sqlite'));
    db.pragma(`user_version = ${LOG_SCHEMA_VERSION + 1}`);
    db.close();
    assertRefused(await start('newer-logs', ''), /the log store .* cannot be opened/);
  });

  it('refuses a damaged database file', async () => {
    const dataDir = path.join(dir, 'damaged');
    mkdirSync(dataDir, { recursive: true });
    writeFileSync(path.join(dataDir, 'agt-dispatch.sqlite'), 'not a database, only text '.repeat(100));
    assertRefused(await start('damaged', ''), /the database .* cannot be opened/);
  });

  it('refuses to start after an interrupted restore, and creates no empty database (BAK-11)', async () => {
    const dataDir = path.join(dir, 'interrupted');
    mkdirSync(dataDir, { recursive: true });
    writeRestoreMarker(dataDir, { id: 'interrupted', preRestoreBackup: 'pre-restore-backup-x.zip', failedAt: null });
    assertRefused(await start('interrupted', ''), /A restore was interrupted .*restore the pre-restore backup pre-restore-backup-x\.zip by hand/);
    assert.equal(existsSync(path.join(dataDir, 'agt-dispatch.sqlite')), false);
  });

  it('starts when the restore was complete, and deletes the marker it left behind (BAK-11)', async () => {
    const dataDir = path.join(dir, 'complete');
    mkdirSync(dataDir, { recursive: true });
    const db = openDatabase(path.join(dataDir, 'agt-dispatch.sqlite'));
    saveRestoreMarkerId(db, 'complete');
    db.close();
    writeRestoreMarker(dataDir, { id: 'complete', preRestoreBackup: 'pre-restore-backup-x.zip', failedAt: null });
    // A port in use ends the process once everything before listening has run.
    const blocker = createServer();
    await new Promise<void>((resolve) => blocker.listen(0, '127.0.0.1', resolve));
    const { port } = blocker.address() as AddressInfo;
    try {
      const result = await start('complete', `server:\n  host: 127.0.0.1\n  port: ${port}\n`);
      assertRefused(result, /cannot listen on/);
      assert.match(result.stdout, /The last restore ended before it could clean up\. Its data is complete/);
    } finally {
      blocker.close();
    }
    assert.equal(existsSync(restoreMarkerPath(dataDir)), false);
  });

  it('refuses a port that is already in use', async () => {
    const blocker = createServer();
    await new Promise<void>((resolve) => blocker.listen(0, '127.0.0.1', resolve));
    const { port } = blocker.address() as AddressInfo;
    try {
      assertRefused(await start('port', `server:\n  host: 127.0.0.1\n  port: ${port}\n`), new RegExp(`cannot listen on 127\\.0\\.0\\.1:${port} \\(EADDRINUSE\\)`));
    } finally {
      blocker.close();
    }
  });

  it('refuses an invalid config file', async () => {
    assertRefused(await start('config', 'server:\n  prot: 80\n'), /server\.prot/);
  });
});
