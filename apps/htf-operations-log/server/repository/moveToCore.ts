/** Brings the shared tables of a 1.x database to the core and the libraries. Never edit it once it is released. */
import { AGT_SIGN_IN_SCHEMA } from '@agt/agt-sign-in/server/accounts';
import { MEMBER_LIMITS } from '@agt/core/lib/members';
import { parseUploadUrl } from '@agt/core/lib/uploads';
import { nameKey, uniqueNames } from '@agt/core/lib/validation';
import { CORE_MIGRATIONS } from '@agt/core/server/schema';
import type { Db } from '@agt/core/server/sqlite';
import { DISCORD_SCHEMA } from '@agt/discord/server/outbox';
import type { LogImage } from '../../src/lib/logs';
import { LOG, REVISION } from '../repository';

type OldRow = Record<string, string | number | null>;

/** The uploads that a revision's content, stored as JSON, shows. */
const revisionUploads = (content: string): string[] =>
  (JSON.parse(content) as { images: LogImage[] }).images.flatMap(({ url }) => parseUploadUrl(url)?.id ?? []);

/**
 * Moves the members, their sessions, the images and the Discord messages of 1.x into the tables that the core and the
 * libraries have for them. The old tables are dropped, never renamed, which would change how the logs refer to them.
 */
export function moveToCore(db: Db): void {
  const now = new Date().toISOString();
  const take = (table: string) => db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all() as OldRow[];
  const old = { members: take('members'), sessions: take('member_sessions'), uploads: take('uploads'), announcements: take('log_announcements') };
  for (const table of ['log_announcements', 'member_sessions', 'uploads', 'members']) db.exec(`DROP TABLE ${table}`);
  for (const name of ['0002_members', '0003_images']) db.exec(CORE_MIGRATIONS.find((migration) => migration.name === name)!.sql);
  for (const library of [AGT_SIGN_IN_SCHEMA, DISCORD_SCHEMA]) db.exec(library.migrations[0].sql);

  // 1.x allowed longer names, and one name twice. AGT members choose first: AGT IAM sets their names at every sign-in.
  const nameOf = uniqueNames(MEMBER_LIMITS.displayName.max);
  const addMember = db.prepare(`INSERT INTO members (id, auth_source, username, display_name, name_key, password_hash, role, is_active, created_at, updated_at)
    VALUES (@id, @auth_source, @username, @name, @name_key, @password_hash, @role, @is_active, @created_at, @updated_at)`);
  const addAccount = db.prepare(`INSERT INTO agt_accounts (member_id, traveller_id, permission, created_at, updated_at)
    VALUES (@id, @iam_traveller_id, @permission, @created_at, @synced)`);
  const isAgt = (member: OldRow) => member.auth_source === 'agt_iam';
  for (const member of [...old.members.filter(isAgt), ...old.members.filter((row) => !isAgt(row))]) {
    const name = nameOf(String(member.display_name));
    addMember.run({ ...member, name, name_key: nameKey(name) });
    if (isAgt(member)) addAccount.run({ ...member, permission: member.iam_permission ?? '', synced: member.iam_synced_at ?? member.updated_at });
  }
  const addSession = db.prepare('INSERT INTO member_sessions (token_hash, member_id, expires_at, created_at) VALUES (@token_hash, @member_id, @expires_at, @created_at)');
  for (const session of old.sessions) addSession.run(session);

  const addUpload = db.prepare(`INSERT INTO uploads (id, uploader_type, uploaded_by, mime_type, extension, size_bytes, sha256, width, height, created_at, updated_at)
    VALUES (@id, 'member', @owner_id, @mime_type, @extension, @size, @sha256, @width, @height, @created_at, @updated_at)`);
  for (const upload of old.uploads) addUpload.run(upload);
  // Which logs and open revisions show an image. 1.x looked that up each time.
  const addUse = db.prepare(`INSERT OR IGNORE INTO upload_uses (upload_id, target_type, target_id, created_at, updated_at)
    SELECT id, @type, @target, @now, @now FROM uploads WHERE id = @upload`);
  const shown = db.prepare('SELECT upload_id AS upload, log_id AS target FROM log_images WHERE upload_id IS NOT NULL').all() as { upload: string; target: string }[];
  for (const use of shown) addUse.run({ ...use, type: LOG, now });
  const open = db.prepare("SELECT id, content FROM log_revisions WHERE status IN ('submitted', 'changes_requested')").all() as { id: string; content: string }[];
  for (const { id, content } of open) for (const upload of revisionUploads(content)) addUse.run({ upload, type: REVISION, target: id, now });
  db.prepare('UPDATE uploads SET unused_since = ? WHERE id NOT IN (SELECT upload_id FROM upload_uses)').run(now);

  const addMessage = db.prepare(`INSERT OR IGNORE INTO discord_outbox (id, webhook, event, subject_id, once, status, attempts, next_attempt_at, last_error, created_at, updated_at)
    VALUES (@id, 'announce', 'published', @log_id, 1, @status, @attempts, @next_attempt_at, @last_error, @created_at, @updated_at)`);
  for (const message of old.announcements) addMessage.run(message);
  // The switch has the name of its webhook now.
  db.prepare("UPDATE settings SET key = 'discord.announce.enabled' WHERE key = 'discord.enabled'").run();
}
