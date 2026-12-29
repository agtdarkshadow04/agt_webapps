/** Brings a 3.x database to the core and the libraries. Never edit it once it is released. */
import { AGT_SIGN_IN_SCHEMA } from '@agt/agt-sign-in/server/accounts';
import { MEMBER_LIMITS } from '@agt/core/lib/members';
import { nameKey, uniqueNames } from '@agt/core/lib/validation';
import { detectImage } from '@agt/core/server/images';
import { CORE_MIGRATIONS } from '@agt/core/server/schema';
import type { ReadUpload } from '@agt/core/server/schema';
import type { Db } from '@agt/core/server/sqlite';
import { EVENT } from '../repository';

type Row = Record<string, string | number | null>;

const OLD_TABLES = [
  'altcha_used', 'event_links', 'events', 'national_holidays', 'changelog', 'images', 'member_sessions', 'members', 'sessions', 'admin', 'settings', 'app_secrets',
] as const;

function insert(db: Db, table: string, rows: Row[]): void {
  for (const row of rows) {
    const columns = Object.keys(row);
    db.prepare(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map((column) => `@${column}`).join(', ')})`).run(row);
  }
}

/**
 * Reads every table of 3.x, replaces them with the ones of the core, the libraries and `eventTables`, the app itself, and
 * writes the rows there. What nobody misses stays out: the captchas already solved, and an image whose file is gone.
 */
export const moveToCore = (eventTables: string) => (db: Db, readUpload: ReadUpload): void => {
  const now = new Date().toISOString();
  const old = Object.fromEntries(OLD_TABLES.map((table) => [table, db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()])) as Record<(typeof OLD_TABLES)[number], Row[]>;
  for (const table of OLD_TABLES) db.exec(`DROP TABLE ${table}`);
  for (const name of ['0001_initial', '0002_members', '0003_images']) db.exec(CORE_MIGRATIONS.find((migration) => migration.name === name)!.sql);
  db.exec(AGT_SIGN_IN_SCHEMA.migrations[0].sql);
  db.exec(eventTables);

  // The limits of a backup's size have another name.
  insert(db, 'settings', old.settings.map((setting) => ({ ...setting, key: String(setting.key).replace(/^migration\./, 'backup.') })));
  insert(db, 'admin', old.admin);
  insert(db, 'sessions', old.sessions);
  insert(db, 'app_secrets', old.app_secrets);

  // 3.x called a local member by the username. AGT members choose first: AGT IAM sets their names at every sign-in.
  const nameOf = uniqueNames(MEMBER_LIMITS.displayName.max);
  const isAgt = (member: Row) => member.auth_source === 'agt_iam';
  for (const member of [...old.members.filter(isAgt), ...old.members.filter((row) => !isAgt(row))]) {
    const name = nameOf(String(member.iam_traveller_name ?? member.username));
    const { id, auth_source, username, password_hash, role, is_active, created_at, updated_at } = member;
    insert(db, 'members', [{ id, auth_source, username, display_name: name, name_key: nameKey(name), password_hash, role, is_active, created_at, updated_at }]);
    if (isAgt(member)) {
      insert(db, 'agt_accounts', [{
        member_id: id, traveller_id: member.iam_traveller_id, permission: member.iam_permission ?? '', created_at, updated_at: member.iam_synced_at ?? updated_at,
      }]);
    }
  }
  insert(db, 'member_sessions', old.member_sessions);

  // 3.x did not say who uploaded an image, but the event it belongs to does. The core also wants its width and height.
  const shownBy = new Map(old.events.map((event) => [event.cover_image_id, event]));
  const kept = new Set<unknown>();
  for (const image of old.images) {
    const event = shownBy.get(image.id);
    const bytes = readUpload(String(image.file_name));
    if (!bytes) continue;
    kept.add(image.id);
    const { width, height } = detectImage(bytes) ?? { width: 1, height: 1 };
    let uploader = 'admin';
    if (event?.submitted_by_member_id) uploader = 'member';
    else if (event?.submitter_agt_username) uploader = 'anonymous';
    insert(db, 'uploads', [{
      id: image.id, uploader_type: uploader, uploaded_by: event?.submitted_by_member_id ?? null, mime_type: image.mime_type,
      extension: String(image.file_name).split('.').at(-1)!, size_bytes: image.size_bytes, sha256: image.sha256, width, height,
      unused_since: event ? null : now, created_at: image.created_at, updated_at: image.updated_at,
    }]);
  }

  const links = new Map<unknown, unknown[]>();
  for (const { event_id, url } of old.event_links.sort((a, b) => Number(a.position) - Number(b.position))) links.set(event_id, [...links.get(event_id) ?? [], url]);
  for (const { description_md, cover_image_id, ...event } of old.events) {
    const cover = kept.has(cover_image_id) ? cover_image_id : null;
    insert(db, 'events', [{ ...event, description: description_md ?? '', links: JSON.stringify(links.get(event.id) ?? []), cover_image_id: cover }]);
    if (cover) insert(db, 'upload_uses', [{ upload_id: cover, target_type: EVENT, target_id: event.id, created_at: now, updated_at: now }]);
  }
  insert(db, 'national_holidays', old.national_holidays);
  insert(db, 'changelog', old.changelog);
};
