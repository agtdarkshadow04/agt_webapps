import { CORE_MIGRATIONS, openMigrated } from '@agt/core/server/schema';
import type { AppSchema, OnOwnedMigration } from '@agt/core/server/schema';
import type { Db, Migration } from '@agt/core/server/sqlite';
import { AGT_SIGN_IN_SCHEMA } from '@agt/agt-sign-in/server/accounts';
import { DISCORD_SCHEMA } from '@agt/discord/server/outbox';
import initialSchema from './migrations/0001_initial.sql';
import members from './migrations/0002_members.sql';
import articles from './migrations/0003_articles.sql';
import writing from './migrations/0004_writing.sql';
import images from './migrations/0005_images.sql';
import covers from './migrations/0005_covers.sql';
import discord from './migrations/0006_discord.sql';
import listFetches from './migrations/0007_list_fetches.sql';
import revisionDrafts from './migrations/0008_revision_drafts.sql';

/**
 * Dispatch 1.x had this one list for everything. The core and the libraries have the tables of its first two migrations,
 * the images and the Discord messages now (`MOVE_TO_CORE`); the others are still Dispatch's own and keep their numbers.
 * Never edit it: 1.x databases and backups depend on it.
 */
const BEFORE_THE_CORE: Migration[] = [
  { version: 1, name: '0001_initial', sql: initialSchema },
  { version: 2, name: '0002_members', sql: members },
  { version: 3, name: '0003_articles', sql: articles },
  { version: 4, name: '0004_writing', sql: writing },
  { version: 5, name: '0005_images', sql: images },
  { version: 6, name: '0006_discord', sql: discord },
  { version: 7, name: '0007_list_fetches', sql: listFetches },
];

/** Dispatch's own migrations. Never edit a released one; add a new one at the end. */
export const MIGRATIONS: Migration[] = [
  ...BEFORE_THE_CORE.filter(({ version }) => version > 2 && version !== 6)
    .map((migration) => (migration.version === 5 ? { version: 5, name: '0005_covers', sql: covers } : migration)),
  { version: 8, name: '0008_revision_drafts', sql: revisionDrafts },
];

const coreMigration = (name: string) => CORE_MIGRATIONS.find((migration) => migration.name === name)!.sql;
const [agtAccounts] = AGT_SIGN_IN_SCHEMA.migrations;
const [discordOutbox] = DISCORD_SCHEMA.migrations;

/**
 * Moves 1.x's members into the core's table and AGT sign-in's `agt_accounts`, with their sessions, its images and
 * their uses into the core's tables, and its Discord messages into the library's. The old tables are dropped, never
 * renamed, which would change how the other tables refer to them.
 */
const MOVE_TO_CORE = `
  CREATE TEMP TABLE old_members AS SELECT * FROM members ORDER BY rowid;
  CREATE TEMP TABLE old_member_sessions AS SELECT * FROM member_sessions ORDER BY rowid;
  DROP TABLE member_sessions;
  DROP TABLE members;
  ${coreMigration('0002_members')}
  ${agtAccounts.sql}
  INSERT INTO members (id, auth_source, username, display_name, name_key, password_hash, role, security_level, is_active, created_at, updated_at)
    SELECT id, auth_source, username, display_name, name_key, password_hash, role, security_level, is_active, created_at, updated_at FROM old_members;
  INSERT INTO agt_accounts (member_id, traveller_id, permission, created_at, updated_at)
    SELECT id, iam_traveller_id, coalesce(iam_permission, ''), created_at, coalesce(iam_synced_at, updated_at) FROM old_members WHERE auth_source = 'agt_iam';
  INSERT INTO member_sessions (token_hash, member_id, remembered, expires_at, created_at)
    SELECT token_hash, member_id, remembered, expires_at, created_at FROM old_member_sessions;
  DROP TABLE old_members;
  DROP TABLE old_member_sessions;

  CREATE TEMP TABLE old_uploads AS SELECT * FROM uploads ORDER BY rowid;
  CREATE TEMP TABLE old_upload_uses AS SELECT * FROM upload_uses ORDER BY rowid;
  DROP TABLE upload_uses;
  DROP TABLE uploads;
  ${coreMigration('0003_images')}
  INSERT INTO uploads (id, uploader_type, uploaded_by, mime_type, extension, size_bytes, sha256, width, height, unused_since, created_at, updated_at)
    SELECT id, uploader_type, uploaded_by, mime_type, extension, size_bytes, sha256, width, height, unused_since, created_at, updated_at FROM old_uploads;
  INSERT INTO upload_uses (upload_id, target_type, target_id, created_at, updated_at)
    SELECT upload_id, target_type, target_id, created_at, updated_at FROM old_upload_uses;
  DROP TABLE old_uploads;
  DROP TABLE old_upload_uses;

  CREATE TEMP TABLE old_discord_outbox AS SELECT * FROM discord_outbox ORDER BY rowid;
  DROP TABLE discord_outbox;
  ${discordOutbox.sql}
  INSERT INTO discord_outbox (id, webhook, event, subject_id, once, status, attempts, next_attempt_at, last_error, created_at, updated_at)
    SELECT id, webhook, event, article_id, webhook = 'announce', status, attempts, next_attempt_at, last_error, created_at, updated_at FROM old_discord_outbox;
  DROP TABLE old_discord_outbox;
`;

export const SCHEMA: AppSchema = {
  migrations: MIGRATIONS,
  tables: [
    'categories', 'civilizations', 'articles', 'article_events', 'articles_fts',
    'article_revisions', 'deletion_requests', 'list_fetches',
  ],
  libraries: [AGT_SIGN_IN_SCHEMA, DISCORD_SCHEMA],
  earlier: { migrations: BEFORE_THE_CORE, versions: { core: 3, [AGT_SIGN_IN_SCHEMA.owner]: 1, [DISCORD_SCHEMA.owner]: 1, app: 7 }, reshape: MOVE_TO_CORE },
};

/** Opens Dispatch's database and runs its pending migrations. */
export const openDatabase = (file: string, options: { onMigration?: OnOwnedMigration } = {}): Db =>
  openMigrated(file, SCHEMA, { onApplied: options.onMigration });
