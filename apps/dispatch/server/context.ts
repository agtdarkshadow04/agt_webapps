import type { CoreContext } from '@agt/core/server/context';
import { defineSettings } from '@agt/core/server/settings';
import { EDITABLE_SETTINGS } from './config';
import type { ResolvedConfig } from './config';

/** The application state of the core, and what only Dispatch needs. */
export interface AppContext extends CoreContext {
  config: ResolvedConfig;
  /** `AGT_DISPATCH_IAM_API_KEY` (IAM-1, SEC-8): the App ID's API key for AGT sign-in, or null. */
  iamApiKey: string | null;
  /**
   * The Discord webhook URLs (DSC-1, SEC-8), checked at startup: `AGT_DISPATCH_DISCORD_ANNOUNCE_WEBHOOK_URL` and
   * `AGT_DISPATCH_DISCORD_STAFF_WEBHOOK_URL`, or null. Never logged, stored, backed up or returned.
   */
  discordWebhooks: { announce: string | null; staff: string | null };
}

/** Dispatch's settings, read with the core's precedence: config file, then dashboard, then default. */
export const {
  keys: SETTING_KEYS, isDefinedInConfig, settingStates, setting, settingOrDefault, checkSettingChanges, retentionLimits, backupLimits,
} = defineSettings(EDITABLE_SETTINGS);
