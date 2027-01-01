import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

// What `docs/guide.md` asks of every app's own code, where a look at the text is enough to check it. The look of the
// pages has its own checks in `look.test.ts`.

const apps = ['../template', ...readdirSync('../apps').map((name) => path.join('../apps', name))].filter((app) => existsSync(path.join(app, 'package.json')));

const filesOf = (app: string, folder: string, extensions: RegExp) => readdirSync(path.join(app, folder), { recursive: true, encoding: 'utf8' })
  .filter((name) => extensions.test(name) && !/(^|\/)test\/|\.test\.ts$/.test(name)).map((name) => path.join(app, folder, name));

/** Fails on the first file with a line that matches, unless `except` allows the file. */
function refuse(files: string[], pattern: RegExp, instead: string, except: RegExp = /(?!)/) {
  assert.ok(files.length > 0);
  for (const file of files.filter((name) => !except.test(name))) {
    readFileSync(file, 'utf8').split('\n').forEach((line, index) => assert.ok(!pattern.test(line), `${file}:${index + 1}: ${instead}`));
  }
}

describe('the code of every app', () => {
  const server = apps.flatMap((app) => filesOf(app, 'server', /\.ts$/));
  const pages = apps.flatMap((app) => filesOf(app, 'src', /\.tsx?$/));
  const styles = apps.flatMap((app) => filesOf(app, 'src', /\.css$/));

  it('reads the environment only in server/index.ts, and logs only through the logger', () => {
    refuse(server, /\bprocess\.env\b/, 'the core passes on what server/index.ts reads', /server\/index\.ts$/);
    refuse(server, /\bconsole\./, 'use app.log or request.log, with a source');
  });

  it('keeps its SQL in the repository', () => {
    refuse(server, /\.(prepare|exec)\(\s*[`'"]/, 'SQL belongs in server/repository.ts', /server\/repository(\/[\w-]+)?\.ts$/);
  });

  it('never turns text into HTML', () => {
    refuse(pages, /dangerouslySetInnerHTML|\.innerHTML\b|insertAdjacentHTML/, 'show Markdown with the core\'s Markdown component, and everything else as text');
  });

  it('calls the API, keeps settings and formats values with the core\'s functions', () => {
    refuse(pages, /\bfetch\(/, 'use apiRequest() of @agt/core/lib/client');
    refuse(pages, /\b(localStorage|sessionStorage|indexedDB)\b/, 'use createSettingsStore() of @agt/core/lib/displaySettings or createBrowserStore() of @agt/core/lib/browserStore, and never keep server data');
    refuse(pages, /<svg\b/, 'icons are in @agt/core/ui/Icons');
  });

  it('sizes text in rem, so that the reader\'s text size changes it', () => {
    refuse(styles, /font-size:\s*[\d.]+(px|pt)\b/, 'use rem');
  });

  it('loads nothing from another site', () => {
    refuse(styles, /(@import|url\()\s*['"]?(https?:)?\/\//, 'the core has the fonts, and an app bundles its own files');
    for (const app of apps) {
      for (const page of readdirSync(app).filter((name) => name.endsWith('.html'))) {
        assert.doesNotMatch(readFileSync(path.join(app, page), 'utf8'), /(src|href)="(https?:)?\/\//, `${app}/${page} loads something from another site`);
      }
    }
  });

  it('is explained in a short AGENTS.md with the same parts in every app', () => {
    for (const app of apps) {
      const text = readFileSync(path.join(app, 'AGENTS.md'), 'utf8');
      assert.deepEqual(text.match(/^##? .*/gm)?.slice(1), ['## Where things live', '## Libraries', '## Working here', '## Deviations'], app);
      assert.ok(text.length < 8000, `${app}/AGENTS.md is too long: details go in the app's docs/`);
      assert.equal(readFileSync(path.join(app, 'CLAUDE.md'), 'utf8').trim(), '@AGENTS.md');
      for (const [, places] of text.matchAll(/^\| (`.*?) \|/gm)) {
        for (const [, place] of places.matchAll(/`([^`]+)`/g)) if (!/^@|\*/.test(place)) assert.ok(existsSync(path.join(app, place)), `${app}/AGENTS.md names ${place}, which does not exist`);
      }
    }
  });

  it('says where the app differs from the others, why, and for how long', () => {
    for (const app of apps) {
      const deviations = JSON.parse(readFileSync(path.join(app, 'deviations.json'), 'utf8')) as Record<string, unknown>[];
      assert.ok(Array.isArray(deviations), app);
      for (const { what, why, permanent, issue, ...rest } of deviations) {
        const where = `${app}/deviations.json: ${String(what)}`;
        for (const text of [what, why]) assert.ok(typeof text === 'string' && text.trim().length >= 10, `${where} needs what and why`);
        assert.equal(typeof permanent, 'boolean', where);
        if (permanent) assert.equal(issue, undefined, `${where}: only one that ends has an issue`);
        else assert.match(String(issue), /^https:\/\/github\.com\/[\w-]+\/[\w-]+\/issues\/\d+$/, `${where} needs the issue that ends it`);
        assert.deepEqual(Object.keys(rest), [], where);
      }
      assert.equal(/None from the shared look or behaviour\./.test(readFileSync(path.join(app, 'AGENTS.md'), 'utf8')), deviations.length === 0, `${app}/AGENTS.md and its deviations.json disagree`);
    }
  });

  it('runs the published image of its version', () => {
    for (const app of apps) {
      const { name, version } = JSON.parse(readFileSync(path.join(app, 'package.json'), 'utf8')) as { name: string; version: string };
      assert.deepEqual(readFileSync(path.join(app, 'docker-compose.yml'), 'utf8').match(/(?<=^ +image: ).*/gm), [`ghcr.io/agtdarkshadow04/${name}:${version}`], app);
    }
  });

  it('uses no router, state library, CSS framework or CORS', () => {
    for (const app of apps) {
      const { dependencies, devDependencies = {} } = JSON.parse(readFileSync(path.join(app, 'package.json'), 'utf8')) as Record<'dependencies' | 'devDependencies', Record<string, string>>;
      for (const name of Object.keys({ ...dependencies, ...devDependencies })) {
        assert.doesNotMatch(name, /^(@fastify\/cors|react-router.*|@tanstack\/.*router|redux|@reduxjs\/.*|zustand|mobx|jotai|tailwindcss|bootstrap|@mui\/.*|@radix-ui\/.*)$/, app);
      }
    }
  });
});
