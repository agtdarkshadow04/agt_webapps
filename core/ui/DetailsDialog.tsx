import type { ReactNode } from 'react';
import type { CoreTranslations } from '../lib/translations';
import { Dialog } from './Dialog';
import { SlidersIcon } from './Icons';

interface DetailsDialogProps {
  t: CoreTranslations;
  title: string;
  /** The form is read-only, or is being saved. */
  disabled: boolean;
  onClose: () => void;
  children: ReactNode;
}

/**
 * What a form has besides its text. The fields change the form as they are edited, so there is only **Done**, and Enter in
 * a field does nothing.
 */
export function DetailsDialog({ t, title, disabled, onClose, children }: DetailsDialogProps) {
  return (
    <Dialog t={t} id="details-dialog" title={title} icon={<SlidersIcon />} size="medium" onClose={onClose}>
      <div className="form-stack">
        <fieldset className="form-stack" disabled={disabled}>{children}</fieldset>
        <div className="form-actions">
          <button className="button button-primary" type="button" onClick={onClose}>{t.editorDone}</button>
        </div>
      </div>
    </Dialog>
  );
}
