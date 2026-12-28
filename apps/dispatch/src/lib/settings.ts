import { createSettingsStore } from '@agt/core/lib/displaySettings';
import type { DisplaySettings } from '@agt/core/lib/displaySettings';

interface OwnSettings {
  /** Whether the article list's toolbar stays below the header while the list scrolls (#55). Unset, it does not. */
  pinToolbar?: boolean;
}

export type AppSettings = DisplaySettings & OwnSettings;

export const settingsStore = createSettingsStore<OwnSettings>('agt_dispatch_settings',
  (saved) => (saved.pinToolbar === true ? { pinToolbar: true } : {}));
