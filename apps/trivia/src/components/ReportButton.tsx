import { useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError } from '@agt/core/lib/client';
import { errorText, fieldErrorText } from '@agt/core/lib/errors';
import { formatTranslation } from '@agt/core/lib/translations';
import { Dialog } from '@agt/core/ui/Dialog';
import { FormField } from '@agt/core/ui/FormField';
import { AlertIcon } from '@agt/core/ui/Icons';
import { QuietButton } from '@agt/core/ui/QuietButton';
import type { FieldError } from '../lib/errors';
import type { QuestionType } from '../lib/questionTypes';
import { sendReport } from '../lib/reportApi';
import { REPORT_LIMITS, REPORT_REASONS, checkReport } from '../lib/reports';
import type { Translations } from '../translations';

interface ReportButtonProps {
  t: Translations;
  question: { id: string; type: QuestionType };
  /** What the player typed, when it did not count. Otherwise empty. */
  wrongAnswer: string;
}

/** Tells the Moderators what is wrong with a question. For members only. */
export function ReportButton({ t, question, wrongAnswer }: ReportButtonProps) {
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);
  return (
    <div className="report-question">
      <QuietButton icon={<AlertIcon />} label={t.reportProblem} disabled={sent} aria-haspopup="dialog" onClick={() => setOpen(true)} />
      <span role="status">{sent ? t.reportSent : ''}</span>
      {open && <ReportDialog t={t} question={question} wrongAnswer={wrongAnswer} onClose={() => setOpen(false)} onSent={() => { setOpen(false); setSent(true); }} />}
    </div>
  );
}

function ReportDialog({ t, question, wrongAnswer, onClose, onSent }: ReportButtonProps & { onClose: () => void; onSent: () => void }) {
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<FieldError[]>([]);
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);
  const errorOf = (field: string, label: string) => {
    const error = errors.find((found) => found.field === field);
    return error && fieldErrorText(error, label, t);
  };

  async function send(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const { report, errors: found } = checkReport({ reason, note, answer: reason === 'answer_should_count' ? wrongAnswer : '' }, question.type);
    setErrors(found);
    setFailure('');
    if (found.length > 0) return;
    setBusy(true);
    try {
      await sendReport(question.id, report);
      onSent();
    } catch (error) {
      if (error instanceof ApiError && error.fields?.length) setErrors(error.fields as FieldError[]);
      else setFailure(errorText(error, t));
      setBusy(false);
    }
  }

  return (
    <Dialog t={t} id="report-dialog" title={t.reportProblem} icon={<AlertIcon />} size="small" busy={busy} onClose={onClose}>
      <form className="form-stack" noValidate onSubmit={(event) => void send(event)}>
        <p>{t.reportProblemText}</p>
        {failure && <p className="error-note" role="alert">{failure}</p>}
        <FormField label={t['input.reason']} error={errorOf('reason', t['input.reason'])}>
          {(control) => (
            <select {...control} required value={reason} onChange={(event) => setReason(event.target.value)}>
              <option value="">{t.chooseReason}</option>
              {REPORT_REASONS.filter((value) => value !== 'answer_should_count' || wrongAnswer).map((value) => <option key={value} value={value}>{t[`reason.${value}`]}</option>)}
            </select>
          )}
        </FormField>
        {reason === 'answer_should_count' && <p>{t.reportAnswer}: <strong>{wrongAnswer}</strong></p>}
        <FormField label={t['input.details']} error={errorOf('note', t['input.details'])} help={formatTranslation(t.reportNoteHelp, { max: REPORT_LIMITS.note })}>
          {(control) => <textarea {...control} rows={4} maxLength={REPORT_LIMITS.note} value={note} onChange={(event) => setNote(event.target.value)} />}
        </FormField>
        <div className="form-actions">
          <button type="button" className="button button-secondary" disabled={busy} onClick={onClose}>{t.cancel}</button>
          <button type="submit" className="button button-primary" disabled={busy}>{t.sendReport}</button>
        </div>
      </form>
    </Dialog>
  );
}
