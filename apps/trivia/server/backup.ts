/** What a backup holds beyond the core's own data. */
import type { BackupDefinition } from '@agt/core/server/backup';
import { APP_TITLE } from './config';
import { SETTINGS } from './context';
import { SCHEMA } from './db';
import { ensureKeys } from './keys';
import { contentCounts, removeImages } from './repository/images';

export const BACKUP: BackupDefinition = {
  title: APP_TITLE,
  schema: SCHEMA,
  settings: SETTINGS,
  contentCounts,
  onRestore: ensureKeys,
  images: { unlink: removeImages },
};
