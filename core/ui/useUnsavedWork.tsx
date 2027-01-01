import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { holdPage } from '../lib/leaving';
import type { CoreTranslations } from '../lib/translations';
import { ConfirmDialog } from './Dialog';

/** A save that takes longer no longer keeps the reader waiting: the page asks. */
const PATIENCE_MS = 3000;

interface UnsavedWorkOptions {
  t: Pick<CoreTranslations, 'unsavedHeading' | 'unsavedText' | 'leaveUnsaved' | 'keepEditing'>;
  /** Whether the page has changes that are not saved. */
  dirty: boolean;
  /** Saves them without asking, for a draft that saves itself. `false`, or a rejection, makes the page ask after all. */
  save?: (() => Promise<boolean>) | null;
}

/**
 * Nobody loses what they wrote by leaving the page: every way out, such as a link, Back or a tab of the dashboard, saves or
 * asks first. The page shows the `dialog`. What it does once the work is done, such as opening the list after a submission,
 * goes through `finish`, which never asks. Reloading or closing the window gets the browser's own question.
 */
export function useUnsavedWork({ t, dirty, save = null }: UnsavedWorkOptions): { dialog: ReactNode; finish: (go: () => void) => void } {
  const latest = useRef({ dirty, save });
  latest.current = { dirty, save };
  /** While the page goes on to what comes after its work. */
  const finished = useRef(false);
  /** Where the reader wants to go: the last one counts, should they choose again while the page saves. */
  const target = useRef<(() => void) | null>(null);
  const [asking, setAsking] = useState(false);

  const finish = (go: () => void) => {
    finished.current = true;
    try { go(); } finally { finished.current = false; }
  };

  /** On to where the reader wanted to go, once. */
  const goOn = () => {
    const leave = target.current;
    target.current = null;
    setAsking(false);
    if (leave) finish(leave);
  };

  useEffect(() => {
    let shown = true;
    let patience: ReturnType<typeof setTimeout> | undefined;
    const ask = () => { if (shown && target.current) setAsking(true); };
    const release = holdPage((leave) => {
      if (finished.current || !latest.current.dirty) return false;
      const isSaving = target.current !== null;
      target.current = leave;
      if (!latest.current.save) ask();
      else if (!isSaving) {
        clearTimeout(patience);
        patience = setTimeout(ask, PATIENCE_MS);
        void latest.current.save().catch(() => false).then((saved) => {
          if (saved && shown) goOn();
          else ask();
        });
      }
      return true;
    });
    return () => {
      shown = false;
      clearTimeout(patience);
      release();
    };
  }, []);

  useEffect(() => {
    if (!dirty) return undefined;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [dirty]);

  // A save that was under way has ended: there is nothing left to ask.
  useEffect(() => {
    if (asking && !dirty) goOn();
  }, [asking, dirty]);

  const dialog = asking && (
    <ConfirmDialog title={t.unsavedHeading} text={t.unsavedText} confirmLabel={t.leaveUnsaved} cancelLabel={t.keepEditing}
      onCancel={() => { target.current = null; setAsking(false); }} onConfirm={goOn} />
  );
  return { dialog, finish };
}
