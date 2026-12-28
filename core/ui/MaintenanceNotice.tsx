import { useSyncExternalStore } from 'react';
import { isMaintenanceActive, subscribeMaintenance } from '../lib/maintenance';

/**
 * The "Maintenance in progress" notice, shown while the server answers `503 maintenance` (FE-5). It never hides the page
 * or signs anyone out; it clears with the next API response that is not `503 maintenance`.
 */
export function MaintenanceNotice({ text }: { text: string }) {
  const active = useSyncExternalStore(subscribeMaintenance, isMaintenanceActive, () => false);
  if (!active) return null;
  return <p className="maintenance-notice" role="status">{text}</p>;
}
