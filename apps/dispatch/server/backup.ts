/** What a backup of Dispatch holds beyond the core's own data (BAK-2, BAK-3). The core does the rest. */
import type { BackupDefinition } from '@agt/core/server/backup';
import { STORED_UPLOAD_NAME } from '../src/lib/uploads';
import { SETTING_KEYS, backupLimits, isDefinedInConfig } from './context';
import { EXPECTED_TABLES, MIGRATIONS } from './db';
import { cancelPendingDiscordMessages, contentCounts, removeUploadRows, storedUploads } from './repository';

export const BACKUP: BackupDefinition = {
  title: 'AGT Dispatch',
  migrations: MIGRATIONS,
  tables: EXPECTED_TABLES,
  sessionTables: ['member_sessions'],
  settings: { keys: SETTING_KEYS, isDefinedInConfig, backupLimits },
  contentCounts,
  // An upload keeps its unused_since, so what was unused long enough goes at the expiry job's next run (UPL-7).
  uploads: { fileName: STORED_UPLOAD_NAME, stored: storedUploads, remove: removeUploadRows },
  // Restored messages are never sent: restoring an old backup must not post old news (DSC-4).
  onRestore: (db) => cancelPendingDiscordMessages(db, 'restored'),
};
