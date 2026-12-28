/** The database: the app's own tables, next to the core's and the libraries'. */
import { AGT_SIGN_IN_SCHEMA } from '@agt/agt-sign-in/server/accounts';
import type { AppSchema } from '@agt/core/server/schema';
import notes from './migrations/0001_notes.sql';

export const SCHEMA: AppSchema = {
  // Never edit a released migration; add a new one at the end.
  migrations: [
    { version: 1, name: '0001_notes', sql: notes },
  ],
  tables: ['notes'],
  libraries: [AGT_SIGN_IN_SCHEMA],
};
