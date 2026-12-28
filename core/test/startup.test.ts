import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { build } from 'esbuild';
import { LogStore } from '../server/logs';
import { readSetupPassword, refusalMessage } from '../server/startup';

describe('refusalMessage (SRV-8)', () => {
  it('gives the reason on one line, without a stack trace', () => {
    const error = new Error('Main database schema version 99 is newer than this application supports (1).\n    at x');
    assert.equal(refusalMessage(error), 'Refusing to start: Main database schema version 99 is newer than this application supports (1).');
    assert.equal(refusalMessage('A restore failed.'), 'Refusing to start: A restore failed.');
  });

  it('names the address for a port it cannot listen on', () => {
    const error = Object.assign(new Error('listen EADDRINUSE: address already in use'), { code: 'EADDRINUSE' });
    assert.equal(refusalMessage(error, { host: '127.0.0.1', port: 8099 }), 'Refusing to start: cannot listen on 127.0.0.1:8099 (EADDRINUSE).');
  });
});

describe('the setup password (AUTH-5)', () => {
  it('stops startup when it is longer than 1024 characters while no admin exists', () => {
    const read = (raw: string | undefined, adminExists: boolean) => readSetupPassword('agt-example', raw, adminExists);
    const long = 'x'.repeat(1025);
    assert.match(read(long, false).error ?? '', /AGT_EXAMPLE_SETUP_PASSWORD is longer than 1024 characters/);
    assert.equal(read(long, true).error, null, 'only warned about once the admin exists');
    assert.equal(read('x'.repeat(1024), false).error, null);
    // Characters are Unicode code points: 1024 emoji are 2048 UTF-16 code units.
    assert.equal(read('😀'.repeat(1024), false).error, null);
    assert.notEqual(read('😀'.repeat(1025), false).error, null);
    // Measured as read from the environment, before trimming.
    assert.notEqual(read(` ${'x'.repeat(1024)}`, false).error, null);
    assert.deepEqual(read('   ', false), { value: null, error: null });
    assert.deepEqual(read(undefined, false), { value: null, error: null });
    assert.deepEqual(read('  a password ', false), { value: 'a password', error: null });
  });
});

describe('a started app (SRV-7)', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'agt-core-startup-'));
  // Inside the repository, so the bundle finds its packages.
  const entry = path.resolve('.test-build/fixtures/exampleServer.mjs');
  const configFile = path.join(dir, 'config.json');
  let port = 0;

  before(async () => {
    await build({
      entryPoints: ['test/fixtures/exampleServer.ts'], bundle: true, platform: 'node', target: 'node26', format: 'esm',
      packages: 'external', loader: { '.sql': 'text' }, outfile: entry, logLevel: 'silent',
    });
    const probe = createServer();
    await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', resolve));
    port = (probe.address() as AddressInfo).port;
    await new Promise((resolve) => probe.close(resolve));
    writeFileSync(path.join(dir, 'package.json'), '{"version":"4.5.6"}');
    writeFileSync(configFile, JSON.stringify({ server: { port }, storage: { dataDir: path.join(dir, 'data') } }));
  });
  after(() => rmSync(dir, { recursive: true, force: true }));

  function run(env: Record<string, string>, onStart?: (stop: () => void) => void) {
    return new Promise<{ code: number | null; stderr: string }>((resolve, reject) => {
      const child = spawn(process.execPath, [entry, dir], { env: { PATH: process.env.PATH, AGT_EXAMPLE_CONFIG_FILE: configFile, ...env } });
      let stdout = '';
      let stderr = '';
      let started = false;
      const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error(`the server did not exit: ${stdout}${stderr}`)); }, 15_000);
      child.stdout.on('data', (chunk: Buffer) => {
        stdout += String(chunk);
        if (!started && stdout.includes('started on')) { started = true; onStart?.(() => child.kill('SIGTERM')); }
      });
      child.stderr.on('data', (chunk: Buffer) => { stderr += String(chunk); });
      child.on('exit', (code) => { clearTimeout(timer); resolve({ code, stderr }); });
    });
  }

  it('listens, logs its start, and shuts down cleanly on SIGTERM', async () => {
    let health: unknown;
    const { code, stderr } = await run({ AGT_EXAMPLE_SETUP_PASSWORD: 'temporary' }, (stop) => {
      void fetch(`http://127.0.0.1:${port}/api/health`).then(async (response) => { health = await response.json(); }).finally(stop);
    });
    assert.equal(stderr, '');
    assert.equal(code, 0);
    assert.deepEqual(health, { status: 'ok' });

    const logs = LogStore.open(path.join(dir, 'data/logs.sqlite'));
    const entries = logs.listServer({}, 100).items;
    logs.close();
    const messages = entries.map((entry) => entry.message);
    assert.ok(messages.includes('Applied database migration core/0001_initial.'));
    assert.ok(messages.includes('No admin account exists yet. Open /admin and use AGT_EXAMPLE_SETUP_PASSWORD to create it.'));
    assert.ok(messages.includes('Set AGT_EXAMPLE_API_KEY.'), "the app's own warning");
    assert.ok(messages.includes('Shutting down (SIGTERM).'));
    const startup = entries.find((entry) => entry.source === 'startup')!;
    assert.match(startup.message, /^AGT Example 4\.5\.6 started on http:\/\/127\.0\.0\.1:\d+ \(configuration from /);
    assert.deepEqual(startup.details.schemaVersions, { core: 3, app: 1 });
  });

  it("refuses to start when the app's own variables are wrong", async () => {
    assert.deepEqual(await run({ AGT_EXAMPLE_API_KEY: 'wrong' }), { code: 1, stderr: 'Refusing to start: AGT_EXAMPLE_API_KEY is not a key.\n' });
  });
});
