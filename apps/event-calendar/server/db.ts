/** The database: the calendar's tables, next to the core's and the libraries', and how a database of 3.x becomes one of these. */
import { AGT_SIGN_IN_SCHEMA } from '@agt/agt-sign-in/server/accounts';
import type { AppSchema } from '@agt/core/server/schema';
import type { Migration } from '@agt/core/server/sqlite';
import initialSchema from './migrations/0001_initial.sql';
import recordTimestamps from './migrations/0002_record_timestamps.sql';
import members from './migrations/0003_members.sql';
import events from './migrations/0004_events.sql';
import { moveToCore } from './repository/moveToCore';

/** 3.x had this one list for everything. Never edit it: 3.x backups depend on it. */
const BEFORE_THE_CORE: Migration[] = [
  { version: 1, name: '0001_initial', sql: initialSchema },
  { version: 2, name: '0002_record_timestamps', sql: recordTimestamps },
  { version: 3, name: '0003_members', sql: members },
];

/** The app's own migrations. Never edit a released one; add a new one at the end. */
export const MIGRATIONS: Migration[] = [
  { version: 4, name: '0004_events', sql: events },
];

export const SCHEMA: AppSchema = {
  migrations: MIGRATIONS,
  tables: ['events', 'altcha_used', 'national_holidays', 'changelog'],
  libraries: [AGT_SIGN_IN_SCHEMA],
  earlier: { migrations: BEFORE_THE_CORE, versions: { core: 3, [AGT_SIGN_IN_SCHEMA.owner]: 1, app: 4 }, reshape: moveToCore(events) },
};
