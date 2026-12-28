import { useEffect, useState } from 'react';
import { applyDisplaySettings } from '../lib/displaySettings';
import type { DisplaySettings, SettingsStore } from '../lib/displaySettings';

/** The reader's display settings (FE-3): loaded from this browser, applied to the page, and saved with every change. */
export function useDisplaySettings<Settings extends DisplaySettings>(store: SettingsStore<Settings>) {
  const [settings, setSettings] = useState(store.load);
  useEffect(() => {
    applyDisplaySettings(settings);
    try {
      store.save(settings);
    } catch (error: unknown) {
      console.error('Unable to save the display settings', error);
    }
  }, [store, settings]);
  return [settings, setSettings] as const;
}
