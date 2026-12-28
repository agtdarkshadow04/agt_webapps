import { openMigrated } from '@agt/core/server/sqlite';
import type { Db, Migration, OnMigration } from '@agt/core/server/sqlite';
import initialSchema from './migrations/0001_initial.sql';
import members from './migrations/0002_members.sql';
import articles from './migrations/0003_articles.sql';
import writing from './migrations/0004_writing.sql';
import images from './migrations/0005_images.sql';
import discord from './migrations/0006_discord.sql';
import listFetches from './migrations/0007_list_fetches.sql';

/** Numbered plain-SQL migrations. Never edit a released migration; add a new one. */
export const MIGRATIONS: Migration[] = [
  { version: 1, name: '0001_initial', sql: initialSchema },
  { version: 2, name: '0002_members', sql: members },
  { version: 3, name: '0003_articles', sql: articles },
  { version: 4, name: '0004_writing', sql: writing },
  { version: 5, name: '0005_images', sql: images },
  { version: 6, name: '0006_discord', sql: discord },
  { version: 7, name: '0007_list_fetches', sql: listFetches },
];

export const SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1].version;

export const EXPECTED_TABLES = [
  'settings', 'admin', 'sessions', 'app_secrets', 'members', 'member_sessions',
  'categories', 'civilizations', 'articles', 'article_events', 'articles_fts',
  'article_revisions', 'deletion_requests', 'uploads', 'upload_uses', 'discord_outbox', 'list_fetches',
];

/** Opens Dispatch's database and runs its pending migrations. */
export const openDatabase = (file: string, options: { onMigration?: OnMigration } = {}): Db =>
  openMigrated(file, MIGRATIONS, options.onMigration);
