/** What a backup of Dispatch holds beyond the core's own data (BAK-2, BAK-3). The core does the rest. */
import type { BackupDefinition } from '@agt/core/server/backup';
import { giveUpRestoredMessages } from '@agt/discord/server/outbox';
import { SETTINGS } from './context';
import { SCHEMA } from './db';
import { contentCounts, removeCovers } from './repository';

export const BACKUP: BackupDefinition = {
  title: 'AGT Dispatch',
  schema: SCHEMA,
  settings: SETTINGS,
  contentCounts,
  // An upload keeps its unused_since, so what was unused long enough goes at the expiry job's next run (UPL-7).
  images: { unlink: removeCovers },
  // Restored messages are never sent: restoring an old backup must not post old news (DSC-4).
  onRestore: giveUpRestoredMessages,
};
