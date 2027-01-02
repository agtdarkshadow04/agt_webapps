/**
 * What the Release workflow publishes (.github/workflows/release.yml): every app whose newest CHANGELOG heading has a date
 * and whose version has no tag yet. The release pull request writes the date, so it chooses the apps.
 *
 *   node scripts/release.mjs plan          the apps to release, as JSON
 *   node scripts/release.mjs notes <app>   the release notes of its version
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SUITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPOSITORY = 'https://github.com/agtdarkshadow04/agt_webapps';
const TRIAL = 'A trial beside the live site';

/** The newest section of an app's CHANGELOG: its version, its date or `Unreleased`, and its entries. */
function newest(app, suite) {
  const [, section = ''] = readFileSync(path.join(suite, 'apps', app, 'CHANGELOG.md'), 'utf8').split(/^(?=## \[)/m);
  const [, version, date] = /^## \[([^\]]+)\] - (.+)$/m.exec(section) ?? [];
  return { version, date, entries: section.slice(section.indexOf('\n')).trim() };
}

/** An app's version as it is released, or null while its newest section is unreleased. */
export function releaseOf(app, suite = SUITE) {
  const { version, date } = newest(app, suite);
  if (!/^\d{4}-\d\d-\d\d$/.test(date ?? '')) return null;
  const shipped = JSON.parse(readFileSync(path.join(suite, 'apps', app, 'package.json'), 'utf8')).version;
  if (shipped !== version) throw new Error(`apps/${app}: package.json has ${shipped}, and CHANGELOG.md has ${version}.`);
  const [, title] = /^# (.+)$/m.exec(readFileSync(path.join(suite, 'apps', app, 'README.md'), 'utf8'));
  return { app, version, tag: `${app}-v${version}`, title: `${title} ${version}`, prerelease: version.includes('-') };
}

/** Every release that is ready and not in `tags`. */
export function plan(tags, suite = SUITE) {
  return readdirSync(path.join(suite, 'apps')).filter((app) => existsSync(path.join(suite, 'apps', app, 'package.json')))
    .map((app) => releaseOf(app, suite)).filter((release) => release && !tags.includes(release.tag));
}

/** The notes of an app's release: its CHANGELOG entries, and for a beta how to test it. */
export function notes(app, suite = SUITE) {
  const { tag, prerelease } = releaseOf(app, suite) ?? (() => { throw new Error(`apps/${app} has nothing to release.`); })();
  const { entries } = newest(app, suite);
  if (!prerelease) return `${entries}\n`;
  const readme = readFileSync(path.join(suite, 'apps', app, 'README.md'), 'utf8');
  const anchor = readme.includes(`\n### ${TRIAL}\n`) ? `#${TRIAL.toLowerCase().replaceAll(' ', '-')}` : '';
  return `**This is a beta for testing. Live sites keep their current version.** To test it, follow `
    + `[these steps](${REPOSITORY}/blob/${tag}/apps/${app}/README.md${anchor}). If you already run the trial of the beta before, `
    + `download a backup of it, check out this tag and start it again: the data stays.\n\n${entries}\n`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [command, app] = process.argv.slice(2);
  if (command === 'plan') {
    const listed = spawnSync('git', ['ls-remote', '--tags', 'origin'], { cwd: SUITE, encoding: 'utf8' });
    if (listed.status !== 0) throw new Error(listed.stderr || 'git ls-remote failed.');
    console.log(JSON.stringify(plan([...listed.stdout.matchAll(/refs\/tags\/(\S+?)(?:\^\{\})?$/gm)].map(([, tag]) => tag))));
  } else if (command === 'notes' && app) {
    process.stdout.write(notes(app));
  } else {
    console.error('Usage: release.mjs plan | release.mjs notes <app>');
    process.exitCode = 1;
  }
}
