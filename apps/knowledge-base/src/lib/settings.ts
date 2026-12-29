/** The reader's own settings, kept in their browser: the core's display settings and the app's own. */
import { createSettingsStore } from '@agt/core/lib/displaySettings';
import type { DisplaySettings } from '@agt/core/lib/displaySettings';

interface OwnSettings {
  /** Whether the action bar stays below the header. */
  pinToolbar?: boolean;
  /** The list as rows instead of cards. */
  rows?: boolean;
  /** Whether a member gets the downloads of an article. */
  downloads?: boolean;
}

export type AppSettings = DisplaySettings & OwnSettings;

export const settingsStore = createSettingsStore<OwnSettings>('agt_knowledge_base_settings',
  (saved) => ({
    ...(saved.pinToolbar === true && { pinToolbar: true }), ...(saved.rows === true && { rows: true }), ...(saved.downloads === true && { downloads: true }),
  }));
