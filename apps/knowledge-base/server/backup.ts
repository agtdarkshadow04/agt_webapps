/** What a backup holds beyond the core's own data. */
import type { BackupDefinition } from '@agt/core/server/backup';
import { APP_TITLE } from './config';
import { SETTINGS } from './context';
import { SCHEMA } from './db';
import { contentCounts } from './repository';

export const BACKUP: BackupDefinition = {
  title: APP_TITLE,
  schema: SCHEMA,
  settings: SETTINGS,
  contentCounts,
  // An article names its images only in its text, which shows a missing image as its description. There is no cover to empty.
  images: { unlink: () => {} },
};
