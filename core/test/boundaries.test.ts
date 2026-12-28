import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { isBuiltin } from 'node:module';
import path from 'node:path';
import { describe, it } from 'node:test';

// The core never depends on an app and never names one: apps are built on the core, not the other way round.

const CORE = path.resolve('.');
const files = ['lib', 'server', 'ui'].flatMap((folder) => readdirSync(folder, { recursive: true, encoding: 'utf8' })
  .map((name) => path.join(folder, name))).filter((name) => /\.(ts|tsx|sql|css)$/.test(name));
const { dependencies } = JSON.parse(readFileSync('package.json', 'utf8')) as { dependencies: Record<string, string> };
const apps = readdirSync('../apps', { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name);

const importsOf = (text: string) =>
  [...text.matchAll(/(?:\bfrom\s+|\bimport\s*\(?\s*)'([^']+)'/g)].map((match) => match[1]);

describe('core boundaries', () => {
  it('imports only its own files, Node.js and its declared packages', () => {
    assert.ok(files.length > 0);
    for (const file of files) {
      for (const source of importsOf(readFileSync(file, 'utf8'))) {
        if (source.startsWith('.')) {
          const target = path.resolve(path.dirname(file), source);
          assert.ok(target.startsWith(`${CORE}${path.sep}`), `${file} imports ${source}, outside the core`);
        } else if (!isBuiltin(source)) {
          const name = source.split('/').slice(0, source.startsWith('@') ? 2 : 1).join('/');
          assert.ok(name in dependencies, `${file} imports ${name}, which core/package.json does not list`);
        }
      }
    }
  });

  it('names no app', () => {
    assert.ok(apps.length > 0);
    for (const file of files) {
      const text = readFileSync(file, 'utf8');
      for (const app of apps) {
        const words = app.split('-').join('[-_ ]');
        assert.doesNotMatch(text, new RegExp(`\\bagt[-_ ]${words}`, 'i'), `${file} names the app ${app}`);
      }
    }
  });
});
