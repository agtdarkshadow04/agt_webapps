/**
 * Starts a new app from `template/`: node scripts/new-app.mjs <name> "<title>" <port>, such as
 * `node scripts/new-app.mjs event-calendar "AGT Event Calendar" 8085`. It copies the template to `apps/<name>`, renames
 * everything in it, and adds the app to the root README. Then run `npm install`, and make the app your own.
 */
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SUITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const README_HEADER = '| App | Folder | Port |\n| --- | --- | --- |\n';

/** The ports of the template and of every app, from the one place that names them. */
export function portsInUse(suite = SUITE) {
  const folders = ['template', ...readdirSync(path.join(suite, 'apps')).map((name) => `apps/${name}`)];
  return new Map(folders.map((folder) => [folder, path.join(suite, folder, 'server/config.ts')]).filter(([, file]) => existsSync(file))
    .map(([folder, file]) => [Number(/DEFAULT_PORT = (\d+)/.exec(readFileSync(file, 'utf8'))?.[1]), folder]));
}

/** What is wrong with the arguments, or null. */
export function problemOf({ name, title, port }, suite = SUITE) {
  if (!/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(name ?? '') || name.startsWith('agt-') || name === 'template') {
    return 'The name is the folder in apps/: lowercase words joined by hyphens, without "agt-", such as event-calendar.';
  }
  if (existsSync(path.join(suite, 'apps', name))) return `apps/${name} exists already.`;
  if (!/^[\p{L}\p{N}][\p{L}\p{N} .-]*$/u.test(title ?? '')) return 'The title is the app\'s name for people, such as "AGT Event Calendar".';
  if (!Number.isInteger(port) || port < 8000 || port > 8999) return 'The port is a number from 8000 to 8999.';
  const owner = portsInUse(suite).get(port);
  return owner ? `Port ${port} is ${owner}'s.` : null;
}

/** The text of one of the template's files in the new app. */
export function renamed(text, { name, title, port }) {
  return text
    // What only the template's own documents say.
    .replace(/^<!-- template -->\n[^]*?^<!-- \/template -->\n\n?/gm, '')
    .replaceAll('AGT Template', title)
    .replaceAll('agt-template', `agt-${name}`)
    .replaceAll('agt_template', `agt_${name.replaceAll('-', '_')}`)
    .replaceAll('AGT_TEMPLATE', `AGT_${name.replaceAll('-', '_').toUpperCase()}`)
    .replaceAll('template.example.org', `${name}.example.org`)
    // The port, the browser tests' (10000 more), and their AGT IAM's (11000 more).
    .replaceAll('19089', String(port + 11000))
    .replaceAll('8089', String(port))
    // The app is one folder deeper than the template, and in another place of the suite.
    .replace(/(?<![\w./])\.\.\/(?=(core|libraries|docs|README\.md|AGENTS\.md)\b)/g, '../../')
    .replace(/^(\s*context: )\.\.$/m, '$1../..')
    .replaceAll('/suite/template/', `/suite/apps/${name}/`)
    .replace(/(?<![\w/-])template(?=\/|$|\s+(&&|template\/|template$))/gm, `apps/${name}`);
}

/** Copies the template to `target`, `apps/<name>` unless a test says otherwise, and returns the new files. */
export function copyTemplate(app, target = path.join(SUITE, 'apps', app.name)) {
  // What git would commit: no build output, data or secrets.
  const listed = spawnSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: path.join(SUITE, 'template'), encoding: 'utf8' });
  if (listed.status !== 0) throw new Error(listed.stderr || 'git ls-files failed.');
  const files = listed.stdout.split('\0').filter((file) => file && existsSync(path.join(SUITE, 'template', file)));
  for (const file of files) {
    const [from, to] = [path.join(SUITE, 'template', file), path.join(target, file)];
    mkdirSync(path.dirname(to), { recursive: true });
    const data = readFileSync(from);
    if (data.includes(0)) copyFileSync(from, to);
    else writeFileSync(to, renamed(data.toString('utf8'), app));
  }
  return files;
}

/** The root README with the new app at the end of its table. */
export function withRow(readme, { name, title, port }) {
  const start = readme.indexOf(README_HEADER);
  if (start < 0) throw new Error('The root README has no table of apps.');
  const end = readme.indexOf('\n\n', start) + 1;
  return `${readme.slice(0, end)}| [${title}](apps/${name}/README.md) | \`apps/${name}\` | ${port} |\n${readme.slice(end)}`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [name, title, port] = process.argv.slice(2);
  const app = { name, title, port: Number(port) };
  const problem = problemOf(app);
  if (problem) {
    console.error(`${problem}\nUsage: node scripts/new-app.mjs <name> "<title>" <port>`);
    process.exit(1);
  }
  const files = copyTemplate(app);
  const readme = path.join(SUITE, 'README.md');
  writeFileSync(readme, withRow(readFileSync(readme, 'utf8'), app));
  console.log(`Created apps/${name} (${files.length} files) and its row in README.md.

Next:
  npm install
  npm run check --workspace apps/${name}
Then replace the notes with what the app is about, and rewrite its README.md and AGENTS.md.`);
}
