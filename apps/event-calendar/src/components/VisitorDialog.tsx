import { Suspense, lazy, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import type { FieldError } from '@agt/core/lib/errors';
import type { Locale } from '@agt/core/lib/translations';
import { Dialog } from '@agt/core/ui/Dialog';
import { SendIcon } from '@agt/core/ui/Icons';
import { TextField } from '@agt/core/ui/TextField';
import { EVENT_LIMITS, checkAgtUsername } from '../lib/eventInput';
import { eventErrorText } from '../lib/eventTexts';
import type { Translations } from '../translations';

const Captcha = lazy(() => import('./Captcha'));

interface VisitorDialogProps {
  t: Translations;
  locale: Locale;
  /** Why the event was not taken, translated, if that concerns this dialog. */
  error: string | null;
  busy: boolean;
  /** Goes up with each answer, for the next captcha: the last one is used up. */
  attempt: number;
  onSend: (visitor: { agtUsername: string; captcha: string }) => void;
  onClose: () => void;
}

/** The last step of a visitor's event: who sends it, and the captcha. */
export function VisitorDialog({ t, locale, error, busy, attempt, onSend, onClose }: VisitorDialogProps) {
  const nameRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<FieldError | null>(null);
  const [unsolved, setUnsolved] = useState(false);

  const send = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const captcha = new FormData(event.currentTarget).get('altcha');
    const { username, errors } = checkAgtUsername(name);
    const solved = typeof captcha === 'string' && captcha !== '';
    setNameError(errors[0] ?? null);
    setUnsolved(!solved);
    if (solved && errors.length === 0) onSend({ agtUsername: username, captcha });
  };
  const problem = unsolved ? t.captchaRequired : error;
  return (
    <Dialog t={t} id="visitor-dialog" title={t.submitEvent} icon={<SendIcon />} size="small" initialFocus={nameRef} busy={busy} onClose={onClose}>
      <form className="form-stack" noValidate onSubmit={send}>
        <TextField ref={nameRef} label={t.agtUsername} help={t.agtUsernameHelp} error={nameError ? eventErrorText(t, nameError) : undefined}
          maxLength={EVENT_LIMITS.agtUsername} required autoComplete="off" value={name} onChange={(event) => setName(event.target.value)} />
        <Suspense fallback={<p className="loading-note" role="status">{t.loading}</p>}>
          <Captcha key={attempt} locale={locale} onSolved={() => setUnsolved(false)} />
        </Suspense>
        {problem && <p className="error-note" role="alert">{problem}</p>}
        <p className="field-help">{t.submissionLoggingNotice}</p>
        <div className="form-actions">
          <button className="button button-secondary" type="button" disabled={busy} onClick={onClose}>{t.cancel}</button>
          <button className="button button-primary" type="submit" disabled={busy}>{t.submitForReview}</button>
        </div>
      </form>
    </Dialog>
  );
}
