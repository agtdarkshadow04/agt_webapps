import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { isBuiltin } from 'node:module';
import path from 'node:path';
import { describe, it } from 'node:test';

// Apps are built on the libraries and the core, and the libraries on the core, never the other way round. Neither names
// an app.

const foldersIn = (folder: string) => (existsSync(folder) ? readdirSync(folder, { withFileTypes: true }) : [])
  .filter((entry) => entry.isDirectory()).map((entry) => entry.name);
const apps = foldersIn('../apps');
const parts = ['.', ...foldersIn('../libraries').map((name) => path.join('../libraries', name))];

const filesOf = (part: string) => ['lib', 'server', 'testing', 'ui'].map((folder) => path.join(part, folder)).filter((folder) => existsSync(folder))
  .flatMap((folder) => readdirSync(folder, { recursive: true, encoding: 'utf8' }).map((name) => path.join(folder, name)))
  .filter((name) => /\.(ts|tsx|sql|css)$/.test(name));

const importsOf = (text: string) =>
  [...text.matchAll(/(?:\bfrom\s+|\bimport\s*\(?\s*)'([^']+)'/g)].map((match) => match[1]);

describe('the boundaries of the core and the libraries', () => {
  it('imports only its own files, Node.js and its declared packages; of the suite, a library only the core', () => {
    for (const part of parts) {
      const root = path.resolve(part);
      const files = filesOf(part);
      assert.ok(files.length > 0, part);
      const { dependencies, devDependencies = {} } = JSON.parse(readFileSync(path.join(part, 'package.json'), 'utf8')) as Record<
        'dependencies' | 'devDependencies', Record<string, string>>;
      const suite = Object.keys(dependencies).filter((name) => name.startsWith('@agt/'));
      assert.deepEqual(suite, part === '.' ? [] : ['@agt/core'], part);
      for (const file of files) {
        for (const source of importsOf(readFileSync(file, 'utf8'))) {
          if (source.startsWith('.')) {
            const target = path.resolve(path.dirname(file), source);
            assert.ok(target.startsWith(`${root}${path.sep}`), `${file} imports ${source}, outside its package`);
          } else if (!isBuiltin(source)) {
            const name = source.split('/').slice(0, source.startsWith('@') ? 2 : 1).join('/');
            // Only tests use `testing/`.
            const listed = name in dependencies || (path.relative(part, file).startsWith('testing') && name in devDependencies);
            assert.ok(listed, `${file} imports ${name}, which its package.json does not list`);
          }
        }
      }
    }
  });

  it('names no app', () => {
    assert.ok(apps.length > 0);
    for (const file of parts.flatMap(filesOf)) {
      const text = readFileSync(file, 'utf8');
      for (const app of apps) {
        const words = app.split('-').join('[-_ ]');
        assert.doesNotMatch(text, new RegExp(`\\bagt[-_ ]${words}`, 'i'), `${file} names the app ${app}`);
      }
    }
  });
});
