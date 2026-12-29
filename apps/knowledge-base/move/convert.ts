/**
 * Turns a backup of AGT Knowledge Base 3 (PostgreSQL) into one that this version restores. It reads the old backup and
 * writes a new file, and changes nothing else.
 */
import { createHash } from 'node:crypto';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Value } from '@sinclair/typebox/value';
import { AGT_ACCOUNT } from '@agt/agt-sign-in/lib/agtSignIn';
import { excerptOf } from '@agt/core/lib/excerpt';
import { LOCAL, MEMBER_LIMITS, memberUsernameError } from '@agt/core/lib/members';
import { uploadPath } from '@agt/core/lib/uploads';
import type { UploadExtension } from '@agt/core/lib/uploads';
import { nameKey } from '@agt/core/lib/validation';
import { createBackup, parseManifest } from '@agt/core/server/backup';
import { asOperationOwner } from '@agt/core/server/dataWrite';
import { detectImage } from '@agt/core/server/images';
import { LogStore } from '@agt/core/server/logs';
import { parseStoredHash } from '@agt/core/server/passwords';
import { openMigrated } from '@agt/core/server/schema';
import type { SettingDefinition } from '@agt/core/server/settings';
import type { Db } from '@agt/core/server/sqlite';
import { openSafeZip } from '@agt/core/server/zip';
import { BACKUP } from '../server/backup';
import { APP_NAME, APP_TITLE, EDITABLE_SETTINGS, loadConfig } from '../server/config';
import { SCHEMA } from '../server/db';
import { EXCERPT_LENGTH, imagesOf, indexWords, recordShownImages, setTags } from '../server/repository';
import { TAG_LIMITS } from '../src/lib/tags';
import { idsOf, readDump, timeOf } from './dump';
import type { Row } from './dump';
import { moveText } from './text';

/** The schemas of 3.0.0, and of 3.1.0 and 3.1.1, the last versions with PostgreSQL. */
const SCHEMA_3_0 = 23;
const SCHEMA_3_1 = 27;
const LIMITS = { maxEntries: 100_000, maxUncompressedBytes: 8 * 1024 ** 3 };
/** A database dump is as large as the articles make it. An image has at most 10 MB. */
const MAX_ENTRY_BYTES = 2 * 1024 ** 3;

const OLD_LEVELS: Record<string, number> = { Public: 0, Internal: 1, Admin: 5 };
const levelOf = (visibility: unknown): number => {
  const level = typeof visibility === 'string' ? OLD_LEVELS[visibility] : visibility;
  if (typeof level !== 'number' || !Number.isInteger(level) || level < 0 || level > 5) throw new Error(`The backup has an unknown security level: ${String(visibility)}`);
  return level;
};

const flag = (value: string | null): number => (value === 't' ? 1 : 0);
/** Of a column that is never empty in the old database. */
const text = (row: Row, column: string): string => {
  const value = row[column];
  if (value === null || value === undefined) throw new Error(`The backup has a row without ${column}.`);
  return value;
};

/** Gives out names: at most `max` characters, and each one only once, whatever its capitals. */
function uniqueNames(max: number) {
  const taken = new Set<string>();
  return (wanted: string): string => {
    const clean = wanted.replace(/\p{Cc}+/gu, ' ').trim();
    let name = clean;
    for (let count = 1; ; count += 1) {
      const ending = count === 1 ? '' : ` (${count})`;
      name = `${[...clean].slice(0, max - ending.length).join('').trim()}${ending}`;
      if (!taken.has(nameKey(name))) break;
    }
    taken.add(nameKey(name));
    return name;
  };
}

export interface Conversion {
  /** Where the new backup is. */
  file: string;
  counts: { articles: number; versions: number; tags: number; members: number; images: number };
  /** What is different from the old data, one sentence each. */
  notes: string[];
}

export interface ConvertOptions {
  /** Prints the data of a PostgreSQL dump file as `COPY` statements. */
  printDump: (file: string) => string;
  /** The address of the site, for links between articles that leave it out. */
  site?: string | null;
}

/** Writes the new backup into `folder`. */
export async function convert(backup: string, folder: string, { printDump, site = null }: ConvertOptions): Promise<Conversion> {
  const work = mkdtempSync(path.join(tmpdir(), `${APP_NAME}-move-`));
  try {
    const config = loadConfig(path.join(work, 'config.yaml'), {}, work);
    mkdirSync(config.uploadsDir, { recursive: true });
    const { tables, images, appVersion } = await readBackup(backup, work, printDump);
    const db = openMigrated(config.databaseFile, SCHEMA);
    const logs = LogStore.open(config.logDatabaseFile);
    try {
      const { notes, stored, counts } = asOperationOwner(() => db.transaction(() => writeData(db, tables, images, site))());
      for (const { name, data } of stored) writeFileSync(path.join(config.uploadsDir, name), data);
      const made = await createBackup(BACKUP, { config, db, logs, version: `${appVersion}, converted` }, { keep: true, prefix: `${APP_NAME}-converted` });
      const file = path.join(folder, made.fileName);
      copyFileSync(made.path, file);
      // It holds password hashes.
      chmodSync(file, 0o600);
      return { file, counts, notes };
    } finally {
      logs.close();
      db.close();
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

const sha256 = (data: Buffer) => createHash('sha256').update(data).digest('hex');

/** Checks the old backup and takes it apart. */
async function readBackup(backup: string, work: string, printDump: ConvertOptions['printDump']) {
  const zip = await openSafeZip(backup, LIMITS);
  try {
    const entries = new Map(zip.entries.filter((entry) => !entry.isDirectory).map((entry) => [entry.name, entry]));
    const manifestEntry = entries.get('manifest.json');
    if (!manifestEntry) throw new Error(`This is not a backup of ${APP_TITLE}: it has no manifest.json.`);
    const manifest = parseManifest(JSON.parse((await zip.read(manifestEntry)).toString('utf8')), { format: `${APP_NAME}-backup`, title: APP_TITLE });
    if (manifest.formatVersion !== 1 || !entries.has('database.dump')) throw new Error('This backup is not from version 3. It needs no conversion.');
    if (manifest.schemaVersion !== SCHEMA_3_0 && manifest.schemaVersion !== SCHEMA_3_1) {
      throw new Error(`This backup is from version ${manifest.appVersion}. Update that installation to 3.1.1 first, and make a new backup there.`);
    }
    let dump = '';
    const images = new Map<string, Buffer>();
    for (const file of manifest.files) {
      const entry = entries.get(file.path);
      const data = entry && await zip.read(entry, MAX_ENTRY_BYTES);
      if (!data || data.length !== file.size || sha256(data) !== file.sha256) throw new Error(`${file.path} is missing from the backup or damaged. Make a new backup.`);
      if (file.path === 'database.dump') {
        dump = path.join(work, 'database.dump');
        writeFileSync(dump, data);
      } else if (file.path.startsWith('uploads/')) {
        images.set(path.basename(file.path, path.extname(file.path)), data);
      }
    }
    const tables = readDump(printDump(dump));
    if (manifest.schemaVersion === SCHEMA_3_0) addWhat31Added(tables);
    return { tables, images, appVersion: manifest.appVersion };
  } finally {
    zip.close();
  }
}

/** 3.0.0 had no thumbnails and no answers to "Was this helpful?", and only members uploaded images. */
function addWhat31Added(tables: Map<string, Row[]>) {
  for (const table of ['articles', 'article_revisions']) for (const row of tables.get(table) ?? []) row.thumbnail_image_id = null;
  for (const row of tables.get('article_images') ?? []) Object.assign(row, { uploader_type: 'member', unused_since: null });
  tables.set('article_votes', []);
}

interface StoredImage { name: string; data: Buffer }

/** Fills the new database. Returns the images it names, which still have to be stored. */
function writeData(db: Db, tables: Map<string, Row[]>, images: Map<string, Buffer>, site: string | null) {
  const notes: string[] = [];
  const rowsOf = (table: string): Row[] => {
    const rows = tables.get(table);
    if (!rows) throw new Error(`The backup has no table ${table}.`);
    return rows;
  };

  for (const row of rowsOf('admin')) {
    db.prepare('INSERT INTO admin (id, username, password_hash, created_at, updated_at) VALUES (1, ?, ?, ?, ?)')
      .run(text(row, 'username'), text(row, 'password_hash'), timeOf(row.created_at), timeOf(row.updated_at));
  }

  const names = writeMembers(db, rowsOf('local_users'), notes);
  /** A member who is still there has an ID. The name of one who has left stays as text. */
  const people = new Map(rowsOf('app_users').map((row) => [text(row, 'user_id'), text(row, 'display_name')]));
  const personOf = (id: string) => (names.has(id) ? { id, name: names.get(id)! } : { id: null, name: people.get(id) ?? '' });

  const tagName = uniqueNames(TAG_LIMITS.name);
  const tags = new Set<string>();
  for (const row of rowsOf('tags')) {
    const [id, before] = [text(row, 'id'), text(row, 'name')];
    const name = tagName(before);
    if (name !== before) notes.push(`The tag "${before}" is now "${name}".`);
    db.prepare('INSERT INTO tags (id, name, name_key, color, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, name, nameKey(name), text(row, 'color').toLowerCase(), timeOf(row.created_at), timeOf(row.updated_at));
    tags.add(id);
  }

  const { stored, extensions } = writeImages(db, rowsOf('article_images'), images, names, notes);
  const imagePath = (id: string) => (extensions.has(id) ? uploadPath(id, extensions.get(id)!) : null);

  const withoutSite: string[] = [];
  const articles = rowsOf('articles');
  for (const row of articles) {
    const id = text(row, 'id');
    const title = text(row, 'title');
    const { body, linksWithoutSite } = moveText(text(row, 'content'), imagePath, site);
    if (linksWithoutSite > 0) withoutSite.push(title);
    const creator = personOf(text(row, 'created_by'));
    const editor = personOf(text(row, 'modified_by'));
    db.prepare(`INSERT INTO articles (id, title, body, excerpt, thumbnail, security_level, pinned, protected, verified, version,
        created_by, created_by_name, updated_by, updated_by_name, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, title, body, excerptOf(body, EXCERPT_LENGTH), row.thumbnail_image_id, levelOf(JSON.parse(text(row, 'visibility'))),
        flag(row.is_pinned), flag(row.is_protected), flag(row.is_verified), Number(row.version),
        creator.id, creator.name, editor.id, editor.name, timeOf(row.created_at), timeOf(row.updated_at));
    indexWords(db, id, { title, body });
    // A tag that was deleted stayed in its articles, hidden.
    setTags(db, id, idsOf(row.tag_ids).filter((tag) => tags.has(tag)));
  }
  if (withoutSite.length > 0) {
    notes.push(`These articles link to other pages of this site without its address, which readers now see as plain text. Give the address of the site to repair the links: ${withoutSite.map((title) => `"${title}"`).join(', ')}.`);
  }

  const revisions = rowsOf('article_revisions');
  for (const row of revisions) {
    const { body } = moveText(text(row, 'content'), imagePath, site);
    const reviser = personOf(text(row, 'revised_by'));
    db.prepare(`INSERT INTO article_revisions (article_id, version, title, body, thumbnail, images, tags, security_level, pinned, protected, verified,
        revised_by, revised_by_name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(row.article_id, Number(row.version), text(row, 'title'), body, row.thumbnail_image_id, JSON.stringify(imagesOf(body, row.thumbnail_image_id)),
        JSON.stringify(idsOf(row.tag_ids)), levelOf(JSON.parse(text(row, 'visibility'))), flag(row.is_pinned), flag(row.is_protected), flag(row.is_verified),
        reviser.id, reviser.name, timeOf(row.revised_at));
  }
  const current = db.prepare(`SELECT a.id, r.images FROM articles a LEFT JOIN article_revisions r ON r.article_id = a.id AND r.version = a.version`)
    .all() as { id: string; images: string | null }[];
  for (const { id, images: shown } of current) {
    if (shown === null) throw new Error(`The backup has no history of the current version of the article ${id}.`);
    recordShownImages(db, id, JSON.parse(shown) as string[]);
  }

  // The answers of someone who has left went with them.
  for (const row of rowsOf('article_votes').filter(({ user_id: id }) => names.has(id!))) {
    db.prepare('INSERT INTO article_answers (article_id, member_id, answer, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
      .run(row.article_id, row.user_id, row.value, timeOf(row.created_at), timeOf(row.updated_at));
  }

  writeSettings(db, rowsOf('settings'), notes);
  return { notes, stored, counts: { articles: articles.length, versions: revisions.length, tags: tags.size, members: names.size, images: stored.length } };
}

/** Returns the members' names by their ID. */
function writeMembers(db: Db, rows: Row[], notes: string[]): Map<string, string> {
  const names = new Map<string, string>();
  const nameOf = uniqueNames(MEMBER_LIMITS.displayName.max);
  // AGT IAM gives its members their name, so theirs come first. Then whoever has been a member for longer keeps the name.
  const isLocal = (row: Row) => row.auth_source === LOCAL;
  const order = [...rows].sort((a, b) => Number(isLocal(a)) - Number(isLocal(b)) || timeOf(a.created_at).localeCompare(timeOf(b.created_at)));
  for (const row of order) {
    const id = text(row, 'id');
    const before = text(row, 'display_name');
    const name = nameOf(before.trim() || (row.username ?? id));
    if (name !== before) notes.push(`The display name "${before}"${isLocal(row) ? ` of the member ${row.username}` : ''} is now "${name}". The Admin can choose another one.`);
    if (isLocal(row)) {
      if (memberUsernameError(text(row, 'username'))) throw new Error(`The username ${row.username} is not allowed in this version. Change it in the old installation and make a new backup.`);
      if (!parseStoredHash(text(row, 'password_hash'))) notes.push(`The password of ${row.username} cannot be read. The Admin has to set a new one.`);
    }
    const [createdAt, updatedAt] = [timeOf(row.created_at), timeOf(row.updated_at)];
    db.prepare(`INSERT INTO members (id, auth_source, username, display_name, name_key, password_hash, role, security_level, is_active, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, isLocal(row) ? LOCAL : AGT_ACCOUNT, row.username, name, nameKey(name), row.password_hash, text(row, 'role'), Number(row.security_level), flag(row.is_active), createdAt, updatedAt);
    if (!isLocal(row)) {
      db.prepare('INSERT INTO agt_accounts (member_id, traveller_id, permission, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
        .run(id, text(row, 'iam_traveller_id'), row.iam_permission ?? '', createdAt, updatedAt);
    }
    names.set(id, name);
  }
  const withEmail = rows.filter((row) => row.email).map((row) => row.username);
  if (withEmail.length > 0) notes.push(`Email addresses are left out. These members can sign in with their username only: ${withEmail.join(', ')}.`);
  return names;
}

function writeImages(db: Db, rows: Row[], images: Map<string, Buffer>, members: Map<string, string>, notes: string[]) {
  const stored: StoredImage[] = [];
  const extensions = new Map<string, UploadExtension>();
  for (const row of rows) {
    const id = text(row, 'id');
    const data = images.get(id);
    const detected = data && detectImage(data);
    if (!detected) {
      notes.push(`The image ${id} ${data ? 'cannot be read' : 'has no file in the backup'}, so it is left out. Articles show its description instead.`);
      continue;
    }
    const { extension, mimeType, width, height } = detected;
    const createdAt = timeOf(row.created_at);
    db.prepare(`INSERT INTO uploads (id, uploader_type, uploaded_by, mime_type, extension, size_bytes, sha256, width, height, unused_since, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      // Unused until an article is found that shows it.
      .run(id, text(row, 'uploader_type'), members.has(row.uploaded_by ?? '') ? row.uploaded_by : null, mimeType, extension, data.length, sha256(data), width, height,
        row.unused_since === null ? new Date().toISOString() : timeOf(row.unused_since), createdAt, timeOf(row.updated_at));
    extensions.set(id, extension);
    stored.push({ name: `${id}.${extension}`, data });
  }
  return { stored, extensions };
}

function writeSettings(db: Db, rows: Row[], notes: string[]) {
  const known: Record<string, SettingDefinition> = EDITABLE_SETTINGS;
  for (const row of rows) {
    const old = text(row, 'key');
    const isLevel = old === 'articles.defaultVisibility';
    const key = isLevel ? 'articles.defaultLevel' : old;
    const raw: unknown = JSON.parse(text(row, 'value'));
    const value = isLevel ? levelOf(raw) : raw;
    if (!Object.hasOwn(known, key) || !Value.Check(known[key].schema, value)) {
      notes.push(`The setting ${old} is left out: this version does not have it, or not with this value.`);
      continue;
    }
    db.prepare('INSERT INTO settings (key, value, created_at, updated_at) VALUES (?, ?, ?, ?)').run(key, JSON.stringify(value), timeOf(row.created_at), timeOf(row.updated_at));
  }
}
