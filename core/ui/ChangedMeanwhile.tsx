import type { ReactNode } from 'react';
import type { CoreTranslations } from '../lib/translations';
import { Dialog } from './Dialog';
import { HistoryIcon } from './Icons';

interface ChangedMeanwhileProps {
  t: CoreTranslations;
  /** Whether the comparison shows. */
  open: boolean;
  onOpen: (open: boolean) => void;
  /** The writer has seen what would be replaced, and goes on with their own version. */
  onKeep: () => void;
  /** What differs between the content as it is now and what the writer has. */
  children: ReactNode;
}

/**
 * Above a form whose content somebody else has changed since the writer began. Saving waits until they have seen the
 * difference, so nobody overwrites another's work unseen.
 */
export function ChangedMeanwhile({ t, open, onOpen, onKeep, children }: ChangedMeanwhileProps) {
  return (
    <>
      <div className="admin-notice changed-meanwhile" role="status">
        <p>{t.changedMeanwhile}</p>
        <button type="button" className="button button-secondary" aria-haspopup="dialog" onClick={() => onOpen(true)}>{t.compareVersions}</button>
      </div>
      {open && (
        <Dialog t={t} id="changed-meanwhile" title={t.compareVersions} icon={<HistoryIcon />} onClose={() => onOpen(false)}
          footer={(
            <>
              <button type="button" className="button button-secondary" onClick={() => onOpen(false)}>{t.cancel}</button>
              <button type="button" className="button button-primary" onClick={() => { onOpen(false); onKeep(); }}>{t.keepMine}</button>
            </>
          )}>
          <p>{t.keepMineText}</p>
          {children}
        </Dialog>
      )}
    </>
  );
}
