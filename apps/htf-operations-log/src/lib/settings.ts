/** The reader's own settings, kept in their browser: the core's display settings and the app's own. */
import { createSettingsStore } from '@agt/core/lib/displaySettings';
import type { DisplaySettings } from '@agt/core/lib/displaySettings';

interface OwnSettings {
  /** Whether the action bar stays below the header. */
  pinToolbar?: boolean;
}

export type AppSettings = DisplaySettings & OwnSettings;

export const settingsStore = createSettingsStore<OwnSettings>('agt_htf_operations_log_settings',
  (saved) => (saved.pinToolbar === true ? { pinToolbar: true } : {}));
