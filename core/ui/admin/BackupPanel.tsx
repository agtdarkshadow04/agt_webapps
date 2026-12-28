import { useState } from 'react';
import { apiDownload, apiRequest } from '../../lib/client';
import { ConfirmDialog } from '../Dialog';
import { formatTranslation } from '../../lib/translations';
import { downloadBlob } from '../../lib/download';
import { usePageNotices } from '../usePageNotices';
import { errorMessage, useAdmin } from './context';

interface RestoreReport {
  createdAt: string;
  appVersion: string;
  counts: Record<string, number>;
  adminUsername: string | null;
  ignoredSettings: { key: string; reason: string }[];
  droppedFiles: string[];
  config: { included: boolean; applied: false; text: string | null; identical: boolean; diff: string[] };
  preRestoreBackup: string | null;
  /** Set-aside paths a restore could not delete (BAK-4 step 6.2). */
  warnings: string[];
}

export function BackupPanel({ onSessionEnded }: { onSessionEnded: (notice: string) => void }) {
  const admin = useAdmin();
  const { t, locale, definition } = admin;
  const notices = usePageNotices();
  const [file, setFile] = useState<File | null>(null);
  const [report, setReport] = useState<RestoreReport | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [downloading, setDownloading] = useState(false);

  // Fetched rather than followed as a link, so the request carries the app's
  // client header and the audit log attributes it to the dashboard (LOG-13).
  const download = async () => {
    setAsking(false);
    setDownloading(true);
    notices.clear();
    try {
      const { blob, fileName } = await apiDownload('/api/admin/backup', `${definition.slug}-backup.zip`);
      downloadBlob(blob, fileName);
    } catch (error) {
      notices.show('error', errorMessage(error, admin));
    } finally {
      setDownloading(false);
    }
  };

  const send = async (action: 'preview' | 'restore') => {
    if (!file) return;
    const body = new FormData();
    body.set('action', action);
    body.set('backup', file, file.name);
    setBusy(true);
    notices.clear();
    try {
      const result = await apiRequest<RestoreReport>('/api/admin/restore', { method: 'POST', body });
      if (action === 'restore') {
        const notes = [
          t.restoreComplete,
          result.preRestoreBackup ? formatTranslation(t.preRestoreBackup, { file: result.preRestoreBackup }) : '',
          result.warnings.length > 0 ? formatTranslation(t.restoreLeftovers, { paths: result.warnings.join(' ') }) : '',
        ];
        onSessionEnded(notes.filter(Boolean).join(' '));
        return;
      }
      setReport(result);
    } catch (error) {
      setReport(null);
      notices.show('error', errorMessage(error, admin));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="admin-stack">
      <section className="admin-panel" aria-labelledby="backup-title">
        <h2 id="backup-title">{t.downloadBackup}</h2>
        <p>{t.backupIntro}</p>
        <p className="admin-notice">{t.backupWarning}</p>
        <div className="admin-toolbar">
          <button className="button button-primary" type="button" disabled={downloading} onClick={() => setAsking(true)}>
            {t.downloadBackup}
          </button>
          {downloading && <span className="loading-note" role="status">{t.preparingBackup}</span>}
        </div>
        {asking && (
          <ConfirmDialog title={t.downloadBackup} text={t.backupWarning} confirmLabel={t.downloadBackup} cancelLabel={t.cancel} tone="primary"
            onConfirm={() => void download()} onCancel={() => setAsking(false)} />
        )}
      </section>

      <section className="admin-panel" aria-labelledby="restore-title">
        <h2 id="restore-title">{t.restore}</h2>
        <p>{t.restoreIntro}</p>
        <div className="admin-toolbar">
          <label className="field">
            <span>{t.chooseBackup}</span>
            <input type="file" accept=".zip,application/zip"
              onChange={(change) => { setFile(change.target.files?.[0] ?? null); setReport(null); setConfirmed(false); notices.clear(); }} />
          </label>
          <button className="button button-secondary" type="button" disabled={!file || busy} onClick={() => void send('preview')}>{t.preview}</button>
        </div>
        {report && (
          <>
            <h3>{t.backupContents}</h3>
            <p>{new Date(report.createdAt).toLocaleString(locale)} · v{report.appVersion}</p>
            <div className="admin-stats">
              {definition.backupCounts.map(({ key, label }) => (
                <div key={key}><strong>{report.counts[key] ?? 0}</strong><span>{label(t)}</span></div>
              ))}
              <div><strong>{report.adminUsername ?? '—'}</strong><span>{t.adminAccount}</span></div>
            </div>
            {report.ignoredSettings.length > 0 && (
              <details open>
                <summary>{t.ignoredSettings}</summary>
                <ul className="admin-list">{report.ignoredSettings.map((item) => <li key={item.key}>{item.key}: {item.reason}</li>)}</ul>
              </details>
            )}
            {report.config.included && (
              <div className="admin-notice">
                <p>{t.configIncluded}</p>
                {report.config.identical ? <p>{t.configIdentical}</p> : (
                  <details>
                    <summary>{t.configDiff}</summary>
                    <pre className="admin-pre">
                      {report.config.diff.map((line, index) => (
                        <span key={index} className={line.startsWith('+') ? 'diff-add' : line.startsWith('-') ? 'diff-remove' : undefined}>{line}{'\n'}</span>
                      ))}
                    </pre>
                  </details>
                )}
                <button className="button button-secondary" type="button"
                  onClick={() => downloadBlob(new Blob([report.config.text ?? ''], { type: 'text/yaml' }), 'config.yaml')}>
                  {t.downloadConfig}
                </button>
              </div>
            )}
            <p className="admin-notice danger">{t.restoreWarning}</p>
            <label className="check-field">
              <input type="checkbox" checked={confirmed} onChange={(change) => setConfirmed(change.target.checked)} />
              {t.confirmRestore}
            </label>
            <div className="admin-toolbar">
              <button className="button button-primary" type="button" disabled={!confirmed || busy} onClick={() => void send('restore')}>
                {t.restore}
              </button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
