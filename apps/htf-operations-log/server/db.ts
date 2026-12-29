/** The database: the logs' tables, next to the core's and the libraries', and how a database of 1.x becomes one of these. */
import { AGT_SIGN_IN_SCHEMA } from '@agt/agt-sign-in/server/accounts';
import type { AppSchema } from '@agt/core/server/schema';
import type { Migration } from '@agt/core/server/sqlite';
import { DISCORD_SCHEMA } from '@agt/discord/server/outbox';
import initialSchema from './migrations/0001_initial.sql';
import logs from './migrations/0002_logs.sql';
import sheetImport from './migrations/0003_sheet_import.sql';
import members from './migrations/0004_members.sql';
import writingReview from './migrations/0005_writing_review.sql';
import revisions from './migrations/0006_revisions.sql';
import uploads from './migrations/0007_uploads.sql';
import logUploads from './migrations/0007_log_uploads.sql';
import managerRole from './migrations/0008_manager_role.sql';
import discordAnnouncements from './migrations/0009_discord_announcements.sql';
import firstPublication from './migrations/0009_first_publication.sql';
import { moveToCore } from './repository/moveToCore';

/**
 * 1.x had this one list for everything. The core and the libraries have its accounts, settings, images and Discord
 * messages now (`moveToCore()`). Never edit it: 1.x databases and backups depend on it.
 */
const BEFORE_THE_CORE: Migration[] = [
  { version: 1, name: '0001_initial', sql: initialSchema },
  { version: 2, name: '0002_logs', sql: logs },
  { version: 3, name: '0003_sheet_import', sql: sheetImport },
  { version: 4, name: '0004_members', sql: members },
  { version: 5, name: '0005_writing_review', sql: writingReview },
  { version: 6, name: '0006_revisions', sql: revisions },
  { version: 7, name: '0007_uploads', sql: uploads },
  { version: 8, name: '0008_manager_role', sql: managerRole, foreignKeysOff: true },
  { version: 9, name: '0009_discord_announcements', sql: discordAnnouncements },
];

/** The app's own migrations, with the numbers they had in 1.x. Never edit a released one; add a new one at the end. */
export const MIGRATIONS: Migration[] = [
  { version: 2, name: '0002_logs', sql: logs },
  { version: 3, name: '0003_sheet_import', sql: sheetImport },
  { version: 5, name: '0005_writing_review', sql: writingReview },
  { version: 6, name: '0006_revisions', sql: revisions },
  { version: 7, name: '0007_log_uploads', sql: logUploads },
  { version: 9, name: '0009_first_publication', sql: firstPublication },
];

export const SCHEMA: AppSchema = {
  migrations: MIGRATIONS,
  tables: ['logs', 'log_links', 'log_images', 'log_names', 'logs_fts', 'log_events', 'log_revisions'],
  libraries: [AGT_SIGN_IN_SCHEMA, DISCORD_SCHEMA],
  earlier: { migrations: BEFORE_THE_CORE, versions: { core: 3, [AGT_SIGN_IN_SCHEMA.owner]: 1, [DISCORD_SCHEMA.owner]: 1, app: 9 }, reshape: moveToCore },
};
