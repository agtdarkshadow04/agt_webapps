/**
 * An update from an app's last release to this version, and the way back, as its README describes them. CI starts the
 * servers with Docker Compose, and runs this between them from the code of the version that is running:
 *
 *   node <core>/testing/upgrade.mjs <step> <app folder> <URL> <folder for the backups>
 *
 *   seed      the last release, new: makes the Admin, a member, an image and the app's own data, and downloads a backup
 *   upgraded  this version on that data: both accounts sign in, the image is there, and no stored row or file has changed
 *   restored  the last release again, new: the backup from before the update brings everything back
 *
 * The app's data comes from its `tests/upgrade.mjs`. Uses nothing but Node.js and `unzip`.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';

const PASSWORD = 'Example-password-1!';
const SETUP_PASSWORD = 'ci-smoke-test-setup-password';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

const [step, app, url, folder] = process.argv.slice(2);

async function send(method, route, body, cookie) {
  const form = body instanceof FormData;
  const response = await fetch(url + route, {
    method,
    headers: { 'x-agt-request': '1', ...(cookie && { cookie }), ...(body && !form && { 'content-type': 'application/json' }) },
    body: form ? body : body && JSON.stringify(body),
  });
  assert.ok(response.ok, `${method} ${route}: ${response.status} ${response.ok ? '' : await response.text()}`);
  return response;
}
const json = async (...request) => (await send(...request)).json();
const cookieOf = (response) => response.headers.getSetCookie().map((cookie) => cookie.split(';')[0]).find((cookie) => !cookie.endsWith('='));
const signIn = async (kind, username) => cookieOf(await send('POST', `/api/${kind}/login`, { username, password: PASSWORD }));
const setUp = async () => cookieOf(await send('POST', '/api/setup', { setupPassword: SETUP_PASSWORD, username: 'admin', password: PASSWORD }));
const fileForm = (fields) => Object.entries(fields).reduce((form, [name, value]) => { form.set(name, value); return form; }, new FormData());

/** Downloads a backup. */
async function backup(name, admin) {
  const zip = path.join(folder, `${name}.zip`);
  writeFileSync(zip, Buffer.from(await (await send('GET', '/api/admin/backup', undefined, admin)).arrayBuffer()));
  execFileSync('unzip', ['-q', zip, '-d', path.join(folder, name)]);
  return contentOf(name);
}

/** What a backup holds: every table's rows, and every uploaded file. */
function contentOf(name) {
  const content = path.join(folder, name);
  const db = new DatabaseSync(path.join(content, 'database.sqlite'), { readOnly: true });
  // Not the search index, which SQLite keeps in tables of its own, nor SQLite's own tables.
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite~_%' ESCAPE '~' AND name NOT LIKE '%~_fts~_%' ESCAPE '~'")
    .all().map((table) => table.name);
  const rows = Object.fromEntries(tables.map((table) => [table, db.prepare(`SELECT * FROM "${table}"`).all().map((row) => ({ ...row }))]));
  db.close();
  // A restore leaves a mark of its own.
  rows.app_secrets = rows.app_secrets.filter((row) => !Object.values(row).includes('restore_marker_id'));
  const uploads = path.join(content, 'uploads');
  const files = existsSync(uploads) ? readdirSync(uploads).sort().map((file) => [file, readFileSync(path.join(uploads, file)).toString('base64')]) : [];
  return { rows, files };
}

/** Every table and column of `before` is in `after` with the same values. New tables and columns may be added. */
function assertKept(before, after) {
  for (const [table, rows] of Object.entries(before.rows)) {
    assert.ok(after.rows[table], `The table ${table} is gone.`);
    const columns = Object.keys(rows[0] ?? {});
    const sorted = (list) => list.map((row) => JSON.stringify(columns.map((column) => [column, row[column]]))).sort();
    assert.equal(after.rows[table].length, rows.length, `The number of rows in ${table}`);
    assert.deepEqual(sorted(after.rows[table]), sorted(rows), `The rows of ${table}`);
  }
  assert.deepEqual(after.files, before.files, 'The uploaded files');
}

const stateFile = path.join(folder, 'state.json');
const steps = {
  async seed() {
    const { member, seed } = (await import(pathToFileURL(path.resolve(app, 'tests/upgrade.mjs')).href)).default;
    const admin = await setUp();
    await send('POST', '/api/admin/members', { username: 'vega', displayName: 'Vega', password: PASSWORD, ...member }, admin);
    const cookie = await signIn('member', 'vega');
    const image = await json('POST', '/api/member/uploads', fileForm({ file: new File([PNG], 'map.png', { type: 'image/png' }) }), cookie);
    await seed({ image, send: (method, route, body) => json(method, route, body, cookie) });
    await send('PUT', '/api/admin/settings', { values: { 'site.title': 'The title before' } }, admin);
    const { rows } = await backup('before', admin);
    const count = Object.values(rows).flat().length;
    writeFileSync(stateFile, JSON.stringify({ image: image.url }));
    return `${count} rows are stored`;
  },
  async upgraded() {
    const { version } = JSON.parse(readFileSync(path.join(app, 'package.json'), 'utf8'));
    const after = await check('after');
    assert.equal(after.version, version);
    return `${version} has all of them`;
  },
  async restored() {
    const zip = new File([readFileSync(path.join(folder, 'before.zip'))], 'backup.zip', { type: 'application/zip' });
    await send('POST', '/api/admin/restore', fileForm({ action: 'restore', backup: zip }), await setUp());
    return `${(await check('back')).version} has all of them again`;
  },
};

async function check(name) {
  const { image } = JSON.parse(readFileSync(stateFile, 'utf8'));
  const before = contentOf('before');
  const [admin, member] = [await signIn('admin', 'admin'), await signIn('member', 'vega')];
  assert.deepEqual(Buffer.from(await (await send('GET', image, undefined, member)).arrayBuffer()), PNG);
  assertKept(before, await backup(name, admin));
  return json('GET', '/api/admin/session', undefined, admin);
}

mkdirSync(folder, { recursive: true });
console.log(`${step}: ${await steps[step]()}`);
