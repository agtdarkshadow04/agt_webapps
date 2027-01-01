/** Brings a database from before the suite to the core and the libraries. Never edit it once it is released. */
import { AGT_SIGN_IN_SCHEMA } from '@agt/agt-sign-in/server/accounts';
import { MEMBER_LIMITS } from '@agt/core/lib/members';
import { nameKey, uniqueNames } from '@agt/core/lib/validation';
import { detectImage } from '@agt/core/server/images';
import { CORE_MIGRATIONS } from '@agt/core/server/schema';
import type { ReadUpload } from '@agt/core/server/schema';
import type { Db } from '@agt/core/server/sqlite';
import { CATEGORY, QUESTION } from './images';

type Row = Record<string, string | number | null>;

/** In an order in which each can be dropped: a table comes before those it refers to. */
const OLD_TABLES = [
  'ranked_hall_of_fame', 'ranked_seasons', 'ranked_answers', 'ranked_runs', 'daily_answers', 'daily_attempts', 'quiz_result_answers', 'quiz_results',
  'question_reports', 'question_choices', 'questions', 'categories', 'images', 'member_sessions', 'members', 'sessions', 'admin', 'settings', 'app_secrets',
] as const;

function insert(db: Db, table: string, rows: Row[]): void {
  for (const row of rows) {
    const columns = Object.keys(row);
    db.prepare(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map((column) => `@${column}`).join(', ')})`).run(row);
  }
}

/**
 * Reads every old table, replaces them with the ones of the core, the libraries and `triviaTables`, the app itself, and writes
 * the rows there. What stays out: when a member last signed in, an image whose file is gone, and the ID of a deleted member.
 */
export const moveToCore = (triviaTables: string) => (db: Db, readUpload: ReadUpload): void => {
  const now = new Date().toISOString();
  const old = Object.fromEntries(OLD_TABLES.map((table) => [table, db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()])) as Record<(typeof OLD_TABLES)[number], Row[]>;
  for (const table of OLD_TABLES) db.exec(`DROP TABLE ${table}`);
  for (const name of ['0001_initial', '0002_members', '0003_images']) db.exec(CORE_MIGRATIONS.find((migration) => migration.name === name)!.sql);
  db.exec(AGT_SIGN_IN_SCHEMA.migrations[0].sql);
  db.exec(triviaTables);

  insert(db, 'settings', old.settings);
  insert(db, 'admin', old.admin);
  insert(db, 'sessions', old.sessions.map(({ updated_at: _updated, ...session }) => session));
  insert(db, 'app_secrets', old.app_secrets);

  // AGT members choose first: AGT IAM sets their names at every sign-in.
  const nameOf = uniqueNames(MEMBER_LIMITS.displayName.max);
  const isAgt = (member: Row) => member.auth_source === 'agt_iam';
  const members = new Set<unknown>();
  for (const member of [...old.members.filter(isAgt), ...old.members.filter((row) => !isAgt(row))]) {
    const name = nameOf(String(member.iam_traveller_name ?? member.display_name));
    const { id, auth_source, username, password_hash, role, is_active, created_at, updated_at } = member;
    members.add(id);
    insert(db, 'members', [{ id, auth_source, username, display_name: name, name_key: nameKey(name), password_hash, role, is_active, created_at, updated_at }]);
    if (isAgt(member)) {
      insert(db, 'agt_accounts', [{
        member_id: id, traveller_id: member.iam_traveller_id, permission: member.iam_permission ?? '', created_at, updated_at: member.iam_synced_at ?? updated_at,
      }]);
    }
    if (member.leaderboard_opt_in === 1) insert(db, 'member_preferences', [{ member_id: id, leaderboard_opt_in: 1, created_at: updated_at, updated_at }]);
  }
  insert(db, 'member_sessions', old.member_sessions.map(({ updated_at: _updated, ...session }) => session));
  const memberOf = (id: string | number | null) => (members.has(id) ? id : null);

  // Nothing says who uploaded an image, but only its writer could add one to a question. The core also wants its width and height.
  const writers = new Map(old.questions.map((question) => [question.image_id, memberOf(question.created_by)]));
  const shown = new Set([...old.categories.map((category) => category.cover_image_id), ...old.questions.map((question) => question.image_id)]);
  const kept = new Set<unknown>();
  for (const image of old.images) {
    const bytes = readUpload(String(image.file_name));
    if (!bytes) continue;
    kept.add(image.id);
    const { width, height } = detectImage(bytes) ?? { width: 1, height: 1 };
    const uploader = writers.get(image.id) ?? null;
    insert(db, 'uploads', [{
      id: image.id, uploader_type: uploader ? 'member' : 'admin', uploaded_by: uploader, mime_type: image.mime_type,
      extension: String(image.file_name).split('.').at(-1)!, size_bytes: image.size_bytes, sha256: image.sha256, width, height,
      unused_since: shown.has(image.id) ? null : now, created_at: image.created_at, updated_at: image.updated_at,
    }]);
  }
  /** The image as a row has it, with its use recorded: an ID with its description, or neither if the file is gone. */
  const use = (id: string | number | null, alt: string | number | null, target_type: string, target_id: string | number | null) => {
    if (!kept.has(id)) return { id: null, alt: '' };
    insert(db, 'upload_uses', [{ upload_id: id, target_type, target_id, created_at: now, updated_at: now }]);
    return { id, alt };
  };

  for (const category of old.categories) {
    const cover = use(category.cover_image_id, category.cover_alt, CATEGORY, category.id);
    insert(db, 'categories', [{ ...category, cover_image_id: cover.id, cover_alt: cover.alt }]);
  }
  for (const question of old.questions) {
    const image = use(question.image_id, question.image_alt, QUESTION, question.id);
    insert(db, 'questions', [{
      ...question, image_id: image.id, image_alt: image.alt,
      created_by: memberOf(question.created_by), modified_by: memberOf(question.modified_by), approved_by: memberOf(question.approved_by),
    }]);
  }
  insert(db, 'question_choices', old.question_choices);
  insert(db, 'question_reports', old.question_reports.map((report) => ({ ...report, member_id: memberOf(report.member_id), resolved_by: memberOf(report.resolved_by) })));
  for (const table of [
    'quiz_results', 'quiz_result_answers', 'daily_attempts', 'daily_answers', 'ranked_runs', 'ranked_answers', 'ranked_seasons', 'ranked_hall_of_fame',
  ] as const) insert(db, table, old[table]);
};
