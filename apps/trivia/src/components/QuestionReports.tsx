import { useState } from 'react';
import { ApiError } from '@agt/core/lib/client';
import { formatTimestamp } from '@agt/core/lib/datetime';
import { errorText, fieldErrorText } from '@agt/core/lib/errors';
import type { FieldError } from '@agt/core/lib/errors';
import { formatTranslation } from '@agt/core/lib/translations';
import { Chip } from '@agt/core/ui/Chip';
import { StepDialog } from '@agt/core/ui/Review';
import { usePageNotices } from '@agt/core/ui/usePageNotices';
import { closeReport } from '../lib/reportApi';
import type { ReportStep } from '../lib/reportApi';
import { REPORT_LIMITS } from '../lib/reports';
import type { QuestionReport } from '../lib/reports';
import type { Translations } from '../translations';

interface QuestionReportsProps {
  t: Translations;
  locale: string;
  offsetMinutes: number;
  reports: QuestionReport[];
  onClosed: (report: QuestionReport) => void;
  /** Loads the question again: another Moderator closed the report. */
  onStale: () => Promise<void>;
}

/** What members reported about a question, for the Moderators: the open reports, then those that are closed. */
export function QuestionReports({ t, locale, offsetMinutes, reports, onClosed, onStale }: QuestionReportsProps) {
  const [closing, setClosing] = useState<{ report: QuestionReport; step: ReportStep } | null>(null);
  const [noteError, setNoteError] = useState<FieldError | null>(null);
  const [busy, setBusy] = useState(false);
  const notices = usePageNotices();
  if (reports.length === 0) return null;
  const time = (at: string) => formatTimestamp(at, locale, offsetMinutes);

  async function close(report: QuestionReport, step: ReportStep, note: string) {
    if (busy) return;
    setBusy(true);
    setNoteError(null);
    notices.clear();
    try {
      const { report: closed } = await closeReport(report, step, note);
      setClosing(null);
      onClosed(closed);
      notices.show('success', step === 'resolve' ? t.reportResolved : t.reportDismissed);
    } catch (error) {
      if (error instanceof ApiError && error.fields?.length) {
        setNoteError(error.fields[0]);
        return;
      }
      setClosing(null);
      if (error instanceof ApiError && error.status === 409) await onStale();
      notices.show('error', errorText(error, t));
    } finally {
      setBusy(false);
    }
  }
  const ask = (report: QuestionReport, step: ReportStep) => { setNoteError(null); setClosing({ report, step }); };

  return (
    <section aria-labelledby="question-reports">
      <h2 id="question-reports">{t.reports}</h2>
      <ul className="question-reports">
        {reports.map((report) => (
          <li key={report.id} className={report.status === 'open' ? 'is-open' : undefined}>
            <p>
              <strong>{t[`reason.${report.reason}`]}</strong>
              {report.status !== 'open' && <> <Chip tone={report.status === 'resolved' ? 'success' : 'neutral'}>{t[`report.${report.status}`]}</Chip></>}
            </p>
            {report.answer && <p>{t.playerAnswer}: <strong>{report.answer}</strong></p>}
            {report.note && <p className="report-text">{report.note}</p>}
            <p className="field-help">
              {report.reportedBy
                ? formatTranslation(t.reportedBy, { name: report.reportedBy, date: time(report.createdAt) })
                : formatTranslation(t.reportedByFormer, { date: time(report.createdAt) })}
            </p>
            {report.resolvedAt && (
              <p className="field-help">
                {t[`report.${report.status as 'resolved' | 'dismissed'}`]}: {formatTranslation(t.reportClosedBy, { name: report.resolvedBy ?? t['role.Moderator'], date: time(report.resolvedAt) })}
              </p>
            )}
            {report.resolutionNote && <p className="report-text">{report.resolutionNote}</p>}
            {report.status === 'open' && (
              <div className="form-actions">
                <button type="button" className="button button-primary" disabled={busy} onClick={() => ask(report, 'resolve')}>{t.resolveReport}</button>
                <button type="button" className="button button-secondary" disabled={busy} onClick={() => ask(report, 'dismiss')}>{t.dismissReport}</button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {closing && (
        <StepDialog t={t} label={closing.step === 'resolve' ? t.resolveReport : t.dismissReport} text={t.closeReportText} note="optional" noteLabel={t.resolutionNote}
          maxNote={REPORT_LIMITS.resolutionNote} danger={false} error={noteError ? fieldErrorText(noteError, t.resolutionNote, t) : undefined}
          onCancel={() => setClosing(null)} onConfirm={(note) => void close(closing.report, closing.step, note)} />
      )}
    </section>
  );
}
