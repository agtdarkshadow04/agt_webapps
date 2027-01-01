/** What a backup holds beyond the core's own data. */
import type { BackupDefinition } from '@agt/core/server/backup';
import { ensureAttemptKey } from './attempts';
import { APP_TITLE } from './config';
import { SETTINGS } from './context';
import { SCHEMA } from './db';
import { contentCounts, removeImages } from './repository/images';

export const BACKUP: BackupDefinition = {
  title: APP_TITLE,
  schema: SCHEMA,
  settings: SETTINGS,
  contentCounts,
  onRestore: ensureAttemptKey,
  images: { unlink: removeImages },
};
