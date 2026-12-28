import { useEffect, useState } from 'react';
import { apiRequest } from '../lib/client';

/** The settings the public pages need, `defaults` until the server has answered and if it does not. */
export function usePublicSettings<Settings extends object>(defaults: Settings): Settings {
  const [settings, setSettings] = useState(defaults);
  useEffect(() => {
    const controller = new AbortController();
    apiRequest<Settings>('/api/settings/public', { signal: controller.signal })
      .then(setSettings)
      .catch((error: unknown) => {
        if (!controller.signal.aborted) console.error('Unable to load the public settings', error);
      });
    return () => controller.abort();
  }, []);
  return settings;
}
