/** The command: `<backup.zip> [https://the-address-of-the-site]`. README.md says how to run it. */
import { spawnSync } from 'node:child_process';
import { chownSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { convert } from './convert';

function printDump(file: string): string {
  const printed = `${file}.sql`;
  const { status, error, stderr } = spawnSync('pg_restore', ['--data-only', '--no-owner', '--file', printed, file], { encoding: 'utf8' });
  if (status !== 0) throw new Error(`pg_restore could not read the database in the backup: ${error?.message ?? stderr.trim()}`);
  return readFileSync(printed, 'utf8');
}

const [backup, address] = process.argv.slice(2);
try {
  if (!backup) throw new Error('Name the backup to convert.');
  if (address !== undefined && !(/^https?:\/\//.test(address) && URL.canParse(address))) throw new Error('The address of the site has to start with https://.');
  const site = address === undefined ? null : new URL(address);
  const { file, counts, notes } = await convert(backup, path.dirname(path.resolve(backup)), {
    printDump, site: site && `${site.origin}${site.pathname}`.replace(/\/+$/, ''),
  });
  // In a container this is root: the new file belongs to whoever has the old one.
  const { uid, gid } = statSync(backup);
  if (process.getuid?.() === 0) chownSync(file, uid, gid);
  console.log(`${path.basename(file)} is ready.\n`);
  console.log(`${counts.articles} articles with ${counts.versions} versions, ${counts.tags} tags, ${counts.members} members, ${counts.images} images.`);
  if (notes.length > 0) console.log(`\nWhat is different:\n${notes.map((note) => `- ${note}`).join('\n')}`);
} catch (error) {
  console.error(`Nothing was converted. ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
