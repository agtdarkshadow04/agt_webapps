/** What a backup holds beyond the core's own data. */
import type { BackupDefinition } from '@agt/core/server/backup';
import { giveUpRestoredMessages } from '@agt/discord/server/outbox';
import { APP_TITLE } from './config';
import { SETTINGS } from './context';
import { SCHEMA } from './db';
import { contentCounts, removeImages } from './repository';

export const BACKUP: BackupDefinition = {
  title: APP_TITLE,
  schema: SCHEMA,
  settings: SETTINGS,
  contentCounts,
  images: { unlink: removeImages },
  // Restored messages are never sent: restoring an old backup must not post old news.
  onRestore: giveUpRestoredMessages,
};
