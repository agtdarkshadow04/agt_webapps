import { useId, useRef } from 'react';
import type { ReactNode, RefObject } from 'react';
import type { CoreTranslations } from '../lib/translations';
import { XIcon } from './Icons';
import { useDialog } from './useDialog';

/** `small` for a question or a short form, `medium` for a longer one, `large` for tables and lists. */
export type DialogSize = 'small' | 'medium' | 'large';

interface DialogProps {
  t: CoreTranslations;
  /** The id that the button opening it names in `aria-controls`. */
  id: string;
  title: string;
  /** A short line above the title. */
  eyebrow?: string;
  /** The icon beside the title, decorative: the one of the button that opens it. */
  icon?: ReactNode;
  size?: DialogSize;
  onClose: () => void;
  /** Takes focus when the dialog opens; the close button otherwise. */
  initialFocus?: RefObject<HTMLElement | null>;
  /** While the dialog finishes something, nothing closes it. */
  busy?: boolean;
  /** Buttons that stay in view below the scrolling content. */
  footer?: ReactNode;
  children: ReactNode;
}

/**
 * Every dialog of every AGT app (A11Y-2): the title bar with its close button, and the content, which scrolls. The close
 * button, Escape and a click beside the dialog close it, and focus returns to what opened it.
 */
export function Dialog({ t, id, title, eyebrow, icon, size = 'large', onClose, initialFocus, busy = false, footer, children }: DialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const close = () => { if (!busy) onClose(); };
  useDialog(dialogRef, initialFocus ?? closeRef, close);
  return (
    <div className="dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) close(); }}>
      <div id={id} className={`dialog dialog-${size}`} role="dialog" aria-modal="true" aria-labelledby={`${id}-title`} ref={dialogRef}>
        <header className="dialog-header">
          {icon && <span className="dialog-icon">{icon}</span>}
          <div className="dialog-title">
            {eyebrow && <p className="eyebrow">{eyebrow}</p>}
            <h2 id={`${id}-title`}>{title}</h2>
          </div>
          <button ref={closeRef} className="button button-icon dialog-close" type="button" onClick={close} disabled={busy} aria-label={t.closeDialog}>
            <XIcon />
          </button>
        </header>
        <div className="dialog-body">{children}</div>
        {footer && <footer className="dialog-footer">{footer}</footer>}
      </div>
    </div>
  );
}

interface ConfirmDialogProps {
  title: string;
  text: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  /** Optional content between the text and the buttons, such as a note field. */
  children?: ReactNode;
  /** The confirm button's style: `danger` (default) or `primary`. */
  tone?: 'danger' | 'primary';
}

/**
 * The question before an action that cannot be undone (A11Y-2: never `window.confirm`). Focus starts on Cancel, which is
 * also its only way out besides Escape and a click beside it.
 */
export function ConfirmDialog({ title, text, confirmLabel, cancelLabel, onConfirm, onCancel, children, tone = 'danger' }: ConfirmDialogProps) {
  const id = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  useDialog(dialogRef, cancelRef, onCancel);
  return (
    <div className="dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onCancel(); }}>
      <div className="dialog dialog-small" role="alertdialog" aria-modal="true" aria-labelledby={`${id}-title`} aria-describedby={`${id}-text`} ref={dialogRef}>
        <header className="dialog-header">
          <div className="dialog-title"><h2 id={`${id}-title`}>{title}</h2></div>
        </header>
        <div className="dialog-body form-stack">
          <p id={`${id}-text`} className="dialog-text">{text}</p>
          {children}
          <div className="form-actions">
            <button ref={cancelRef} className="button button-secondary" type="button" onClick={onCancel}>{cancelLabel}</button>
            <button className={tone === 'danger' ? 'button danger' : 'button button-primary'} type="button" onClick={onConfirm}>{confirmLabel}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
