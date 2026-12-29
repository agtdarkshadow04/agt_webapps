import { useEffect, useState } from 'react';
import { apiDownload } from '@agt/core/lib/client';
import { parseCsv } from '@agt/core/lib/csv';
import { formatTranslation } from '@agt/core/lib/translations';
import { errorMessage, useAdmin } from '@agt/core/ui/admin/context';
import { PROCESSED_LOGS_HEADER } from '../lib/processedLogsCsv';
import type { AdminTranslations } from './i18n';

const CSV = '/api/published-logs.csv';
/** The columns that tell the rows apart. */
const COLUMNS = ([' Start Date', ' Title (4-6 words)', ' Reporting Traveller', ' Significance ', ' Galaxy'] as const)
  .map((name) => ({ name: name.trim(), index: PROCESSED_LOGS_HEADER.indexOf(name) }));
const ROWS = 10;

/** The published CSV as the AGT History App reads it: how many logs it has, its first ones, and the file. */
export function CsvPreview() {
  const admin = useAdmin<AdminTranslations>();
  const { t } = admin;
  const [logs, setLogs] = useState<string[][] | null>(null);
  const [failure, setFailure] = useState<unknown>(null);

  useEffect(() => {
    // Above the logs, the sheet has a banner and the header.
    apiDownload(CSV, 'published-logs.csv').then(async ({ blob }) => setLogs(parseCsv(await blob.text()).slice(2))).catch(setFailure);
  }, []);

  return (
    <section className="admin-panel" aria-labelledby="csv-title">
      <h2 id="csv-title">{t.csvPreview}</h2>
      <p>{t.csvPreviewIntro}</p>
      {failure !== null && <p className="error-note" role="alert">{errorMessage(failure, admin)}</p>}
      {logs && <p>{formatTranslation(t.csvRows, { count: logs.length })}</p>}
      {logs && logs.length > 0 && (
        <div className="admin-table-wrap" role="region" aria-labelledby="csv-title" tabIndex={0}>
          <table className="admin-table">
            <caption className="sr-only">{formatTranslation(t.csvFirstRows, { count: Math.min(logs.length, ROWS) })}</caption>
            <thead><tr>{COLUMNS.map(({ name }) => <th key={name} scope="col">{name}</th>)}</tr></thead>
            <tbody>
              {logs.slice(0, ROWS).map((cells, row) => <tr key={row}>{COLUMNS.map(({ name, index }) => <td key={name}>{cells[index]}</td>)}</tr>)}
            </tbody>
          </table>
        </div>
      )}
      <div className="form-actions">
        <a className="button button-secondary" href={CSV} target="_blank" rel="noopener noreferrer">{t.csvOpen}</a>
      </div>
    </section>
  );
}
