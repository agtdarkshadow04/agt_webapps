/**
 * Bundles an app's server, or the tests of an app, a library or the core, with esbuild. Run it in the package's folder:
 *
 *   node <core>/build/bundle.mjs server [outfile] [entry]         server/index.ts → dist-server/index.mjs, unless told otherwise
 *   node <core>/build/bundle.mjs test <folder or file> [options]  bundles the tests and runs them; options go to `node --test`
 *
 * The suite's own packages (`@agt/…`) are source, so they are bundled; every other package stays an import.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const suite = path.resolve(import.meta.dirname, '../..');
const packages = ['core', ...readdirSync(path.join(suite, 'libraries')).map((name) => path.join('libraries', name))]
  .map((folder) => path.join(suite, folder)).filter((folder) => existsSync(path.join(folder, 'package.json')));
const alias = Object.fromEntries(packages.map((folder) => [JSON.parse(readFileSync(path.join(folder, 'package.json'), 'utf8')).name, folder]));

const bundle = (options) => build({
  bundle: true, platform: 'node', target: 'node26', format: 'esm', jsx: 'automatic', alias, packages: 'external',
  loader: { '.sql': 'text' }, logLevel: 'warning', ...options,
});

const [command, target, ...options] = process.argv.slice(2);
if (command === 'server') {
  await bundle({ entryPoints: [options[0] ?? 'server/index.ts'], outfile: target ?? 'dist-server/index.mjs' });
} else if (command === 'test' && target) {
  const files = statSync(target).isDirectory()
    ? readdirSync(target).filter((name) => name.endsWith('.test.ts')).map((name) => path.join(target, name)) : [target];
  if (files.length === 0) throw new Error(`No tests in ${target}.`);
  // Emptied first, so a deleted test never runs again.
  const outdir = path.join('.test-build', target.replace(/\.ts$/, '').replaceAll(/[\\/]+/g, '-'));
  rmSync(outdir, { recursive: true, force: true });
  await bundle({ entryPoints: files, outdir, outExtension: { '.js': '.mjs' } });
  const tests = files.map((file) => path.join(outdir, `${path.basename(file, '.ts')}.mjs`));
  process.exitCode = spawnSync(process.execPath, ['--test', ...options, ...tests], { stdio: 'inherit' }).status ?? 1;
} else {
  console.error('Usage: bundle.mjs server [outfile] [entry] | bundle.mjs test <folder or file> [node --test options]');
  process.exitCode = 1;
}
