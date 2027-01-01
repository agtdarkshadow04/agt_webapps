import { useState } from 'react';
import { ApiError } from '@agt/core/lib/client';
import { formatTranslation } from '@agt/core/lib/translations';
import { errorMessage, fieldMessage } from '@agt/core/ui/admin/context';
import { usePageNotices } from '@agt/core/ui/usePageNotices';
import { importSheet } from '../lib/adminApi';
import { SHEET_FILES, SHEET_FILE_MAX } from '../lib/sheetImport';
import type { SheetFile, SheetReport } from '../lib/sheetImport';
import { useApp } from './useApp';

/** The text of a CSV file, or null when it is none. */
async function readText(file: File): Promise<string | null> {
  if (file.size > SHEET_FILE_MAX) throw new ApiError(413, 'The file is too large.', 'file_too_large', undefined, { maxBytes: SHEET_FILE_MAX });
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
    return text.includes('\0') ? null : text;
  } catch {
    return null;
  }
}

/** The Import tab: the Google Sheet of version 1, as its CSV downloads. */
export function ImportPanel() {
  const admin = useApp();
  const { t, locale } = admin;
  const [files, setFiles] = useState<Record<SheetFile, File | null>>({ categories: null, questions: null });
  const [report, setReport] = useState<SheetReport | null>(null);
  const [busy, setBusy] = useState(false);
  const notices = usePageNotices();
  const labels: Record<SheetFile, string> = { categories: t.categoriesFile, questions: t.questionsFile };
  const names: Record<SheetFile, string> = { categories: t.categories, questions: t.questions };

  async function send(preview: boolean) {
    setBusy(true);
    notices.clear();
    try {
      const texts: Record<SheetFile, string> = { categories: '', questions: '' };
      for (const field of SHEET_FILES) {
        const file = files[field];
        const text = file ? await readText(file) : '';
        if (text === null) {
          setReport(null);
          notices.show('error', formatTranslation(t.notCsv, { file: file!.name }));
          setBusy(false);
          return;
        }
        texts[field] = text;
      }
      const result = await importSheet(texts, preview);
      // After an import the numbers are in its notice.
      setReport(result.imported ? null : result);
      if (result.imported) {
        notices.show('success', formatTranslation(t.imported, { categories: String(result.categories.added), questions: String(result.questions.added) }));
      }
    } catch (error) {
      setReport(null);
      notices.show('error', errorMessage(error, admin));
    }
    setBusy(false);
  }

  const hasNew = report !== null && report.categories.added + report.questions.added > 0;
  return (
    <section className="admin-panel" aria-labelledby="import-title">
      <h2 id="import-title">{t.importTitle}</h2>
      <p>{t.importIntro}</p>
      <ol className="admin-list">
        <li>{formatTranslation(t.importBackupStep, { tab: t.tabBackup })}</li>
        <li>{t.importCategoriesStep}</li>
        <li>{t.importQuestionsStep}</li>
        <li>{t.importUploadStep}</li>
      </ol>
      <div className="admin-toolbar">
        {SHEET_FILES.map((field) => (
          <label key={field} className="field">
            <span>{labels[field]}</span>
            <input type="file" accept=".csv,text/csv" disabled={busy}
              onChange={(input) => { const file = input.target.files?.[0] ?? null; setFiles((now) => ({ ...now, [field]: file })); setReport(null); notices.clear(); }} />
          </label>
        ))}
        <button type="button" className="button button-secondary" disabled={busy || (!files.categories && !files.questions)} onClick={() => void send(true)}>{t.preview}</button>
      </div>
      <p className="field-help">{t.importFileHelp}</p>
      {report && (
        <div className="form-stack" role="status">
          <h3>{t.importPreview}</h3>
          <div className="admin-stats">
            {([
              [t.newCategories, report.categories.added], [t.knownCategories, report.categories.skipped], [t.newQuestions, report.questions.added],
              [t.newApproved, report.questions.approved], [t.newPending, report.questions.pending], [t.knownQuestions, report.questions.skipped],
            ] as const).map(([label, count]) => <div key={label}><strong>{count.toLocaleString(locale)}</strong><span>{label}</span></div>)}
          </div>
          <p>{t.importSkipNote}</p>
          {report.problems.length > 0 && (
            <>
              <h3>{formatTranslation(t.importProblems, { count: String(report.problems.length) })}</h3>
              <p>{t.importProblemsText}</p>
              <ul className="admin-list">
                {report.problems.map((problem, index) => {
                  const file = names[problem.field as SheetFile];
                  const { row, column, value } = problem.params ?? {};
                  return <li key={index}>{`${formatTranslation(t.importRow, { file, row: String(row) })} ${fieldMessage(problem, String(column ?? file), admin)}${value === undefined ? '' : ` (${value})`}`}</li>;
                })}
              </ul>
            </>
          )}
          {report.problems.length === 0 && !hasNew && <p className="empty-note">{t.nothingNew}</p>}
        </div>
      )}
      {hasNew && report.problems.length === 0 && (
        <div className="form-actions">
          <button type="button" className="button button-primary" disabled={busy} onClick={() => void send(false)}>{t.tabImport}</button>
        </div>
      )}
    </section>
  );
}
