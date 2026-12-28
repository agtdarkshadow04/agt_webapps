import { openMigrated } from '@agt/core/server/schema';
import type { AppSchema, OnOwnedMigration } from '@agt/core/server/schema';
import type { Db, Migration } from '@agt/core/server/sqlite';
import initialSchema from './migrations/0001_initial.sql';
import members from './migrations/0002_members.sql';
import articles from './migrations/0003_articles.sql';
import writing from './migrations/0004_writing.sql';
import images from './migrations/0005_images.sql';
import discord from './migrations/0006_discord.sql';
import listFetches from './migrations/0007_list_fetches.sql';

/**
 * Dispatch 1.x had this one list for everything. The core has the tables of its first migration now; the others are
 * still Dispatch's own and keep their numbers. Never edit it: 1.x databases and backups depend on it.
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
  ...BEFORE_THE_CORE.slice(1),
];

export const SCHEMA: AppSchema = {
  migrations: MIGRATIONS,
  tables: [
    'members', 'member_sessions',
    'categories', 'civilizations', 'articles', 'article_events', 'articles_fts',
    'article_revisions', 'deletion_requests', 'uploads', 'upload_uses', 'discord_outbox', 'list_fetches',
  ],
  earlier: { migrations: BEFORE_THE_CORE, versions: { core: 1, app: 7 } },
};

/** Opens Dispatch's database and runs its pending migrations. */
export const openDatabase = (file: string, options: { onMigration?: OnOwnedMigration } = {}): Db =>
  openMigrated(file, SCHEMA, options.onMigration);
