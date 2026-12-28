import type { ReactNode } from 'react';
import { Dialog } from '@agt/core/ui/Dialog';
import type { Translations } from '../translations';

interface EditorPanelDialogProps {
  translations: Translations;
  id: string;
  title: string;
  icon: ReactNode;
  /** The article's form is read-only, or busy saving. */
  disabled: boolean;
  onClose: () => void;
  children: ReactNode;
}

/**
 * The write page's Cover image and Article details (the editor bar's icons): the fields stay the form's own and change
 * it as they are edited, so the dialog has only **Done**. It is not a `<form>` and sits outside the article's form, so
 * Enter in a field never submits the article.
 */
export function EditorPanelDialog({ translations: t, id, title, icon, disabled, onClose, children }: EditorPanelDialogProps) {
  return (
    <Dialog t={t} id={id} title={title} icon={icon} size="medium" onClose={onClose}>
      <div className="form-stack">
        <fieldset className="form-stack" disabled={disabled}>{children}</fieldset>
        <div className="form-actions">
          <button className="button button-primary" type="button" onClick={onClose}>{t.editorDone}</button>
        </div>
      </div>
    </Dialog>
  );
}
