/** The database: the app's own tables, next to the core's and the libraries'. */
import { AGT_SIGN_IN_SCHEMA } from '@agt/agt-sign-in/server/accounts';
import type { AppSchema } from '@agt/core/server/schema';
import articles from './migrations/0001_articles.sql';

export const SCHEMA: AppSchema = {
  // Never edit a released migration; add a new one at the end.
  migrations: [
    { version: 1, name: '0001_articles', sql: articles },
  ],
  tables: ['articles', 'article_revisions', 'articles_fts', 'tags', 'article_tags', 'article_answers'],
  libraries: [AGT_SIGN_IN_SCHEMA],
};
