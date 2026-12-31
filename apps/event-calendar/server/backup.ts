/** What a backup holds beyond the core's own data. */
import type { BackupDefinition } from '@agt/core/server/backup';
import { ensureCaptchaKey } from './captcha';
import { APP_TITLE } from './config';
import { SETTINGS } from './context';
import { SCHEMA } from './db';
import { contentCounts, removeCovers } from './repository';

export const BACKUP: BackupDefinition = {
  title: APP_TITLE,
  schema: SCHEMA,
  settings: SETTINGS,
  contentCounts,
  onRestore: ensureCaptchaKey,
  images: { unlink: removeCovers },
};
