import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { copyTemplate, portsInUse, problemOf, withRow } from './new-app.mjs';

const app = { name: 'star-map', title: 'AGT Star Map', port: 8099 };

describe('a new app from the template', () => {
  const folder = mkdtempSync(path.join(tmpdir(), 'new-app-'));
  after(() => rmSync(folder, { recursive: true, force: true }));
  const target = path.join(folder, 'apps', app.name);
  const files = copyTemplate(app, target);
  const read = (file) => readFileSync(path.join(target, file), 'utf8');

  it('has every file, and nothing in it is still the template\'s', () => {
    for (const file of ['package.json', 'Dockerfile', 'docker-compose.yml', '.env.example', 'config.example.yaml', 'AGENTS.md', 'server/index.ts', 'src/App.tsx']) {
      assert.ok(files.includes(file), file);
    }
    for (const file of files) {
      assert.doesNotMatch(file, /template/i);
      assert.doesNotMatch(read(file), /template|\b[189]?8089\b|19089/i, file);
    }
  });

  it('is named after the app', () => {
    assert.equal(JSON.parse(read('package.json')).name, 'agt-star-map');
    assert.match(read('server/config.ts'), /DEFAULT_PORT = 8099;/);
    assert.match(read('.env.example'), /^AGT_STAR_MAP_SETUP_PASSWORD=$/m);
    assert.match(read('src/lib/settings.ts'), /'agt_star_map_settings'/);
    assert.match(read('tests/e2e/fixtures.ts'), /E2E_PORT = 18099;\n.*E2E_IAM_PORT = 19099;/);
    assert.match(read('index.html'), /<title>AGT Star Map<\/title>/);
    assert.match(read('docker-compose.yml'), /context: \.\.\/\.\.\n\s+dockerfile: apps\/star-map\/Dockerfile/);
    assert.match(read('Dockerfile'), /^COPY apps\/star-map apps\/star-map$/m);
    assert.match(read('Dockerfile'), /--workspace apps\/star-map && /);
  });

  it('finds the core, the libraries and the guide one folder higher', () => {
    let found = 0;
    for (const file of files) {
      for (const [, up, place] of read(file).matchAll(/(?<![\w/])((?:\.\.\/)+)((?:core|libraries|docs)\/[\w./-]*)/g)) {
        assert.equal(up, '../../', `${file}: ${up}${place}`);
        assert.ok(existsSync(place), `${file}: ${place}`);
        found += 1;
      }
    }
    assert.ok(found >= 5);
    assert.match(read('AGENTS.md'), /\]\(\.\.\/\.\.\/docs\/guide\.md\)/);
  });

  it('gets a row in the root README', () => {
    const readme = withRow(readFileSync('README.md', 'utf8'), app);
    assert.match(readme, /\| `apps\/dispatch` \| 8084 \|\n(\|.*\n)*\| \[AGT Star Map\]\(apps\/star-map\/README\.md\) \| `apps\/star-map` \| 8099 \|\n\n/);
  });

  it('needs a free name and port', () => {
    assert.equal(problemOf(app), null);
    for (const name of [undefined, 'Star', 'star_map', 'agt-star', '../star', 'template', 'dispatch']) assert.ok(problemOf({ ...app, name }), String(name));
    for (const title of [undefined, '', "Star's", '<b>']) assert.ok(problemOf({ ...app, title }), String(title));
    for (const port of [Number.NaN, 80, 8084, 8089, 18099]) assert.ok(problemOf({ ...app, port }), String(port));
  });

  it('no two apps share a port, and the root README names each one\'s', () => {
    const ports = portsInUse();
    const readme = readFileSync('README.md', 'utf8');
    for (const [port, where] of ports) if (where !== 'template') assert.ok(readme.includes(`| \`${where}\` | ${port} |`), where);
  });
});
