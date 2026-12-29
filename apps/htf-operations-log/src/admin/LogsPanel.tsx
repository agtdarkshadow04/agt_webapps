import { useCallback, useEffect, useRef, useState } from 'react';
import { adminImageFile } from '@agt/core/lib/imageApi';
import { formatTranslation } from '@agt/core/lib/translations';
import { parseUploadUrl } from '@agt/core/lib/uploads';
import { ActionBar } from '@agt/core/ui/ActionBar';
import { errorMessage, useAdmin } from '@agt/core/ui/admin/context';
import { PlainText } from '@agt/core/ui/PlainText';
import { History } from '@agt/core/ui/Review';
import { usePageNotices } from '@agt/core/ui/usePageNotices';
import { LogChips, StatusChips } from '../components/LogChips';
import { LogDetails } from '../components/LogDetails';
import { LogImages } from '../components/LogImages';
import { LatestNote, LogProposal, useLogActions } from '../components/LogReview';
import { agtStardate } from '../lib/logFields';
import { LOG_STATUSES } from '../lib/logRules';
import type { AdminLogPage, LogImage, ManagedLog, ManagedLogDetails } from '../lib/logs';
import { formatLogDate, readableLog } from '../lib/logView';
import { getAdminLog, listAdminLogs } from '../lib/writingApi';
import type { Translations } from '../translations';
import { CsvPreview } from './CsvPreview';
import type { AdminTranslations } from './i18n';

const FILTERS = ['any', ...LOG_STATUSES.filter((status) => status !== 'draft')] as const;
type Filter = (typeof FILTERS)[number];

const useApp = () => useAdmin<AdminTranslations, Translations>();

/** An uploaded image comes from the Admin's route: until its log is published, the public one does not show it to the Admin. */
const adminImage = (image: LogImage): LogImage => {
  const upload = parseUploadUrl(image.url);
  return upload ? { ...image, url: new URL(adminImageFile(upload.id), window.location.origin).href } : image;
};

/** The Operations logs tab: every log but the drafts, each of which the Admin reads and reviews here, and the published CSV. */
export function LogsPanel() {
  const [filter, setFilter] = useState<Filter>('any');
  const [open, setOpen] = useState<string | null>(null);
  /** The log that was open last: its button gets the focus back. */
  const [last, setLast] = useState<string | null>(null);
  const { pt } = useApp();
  const notices = usePageNotices();
  if (open) {
    return (
      <div className="admin-stack">
        <ReviewedLog id={open} onClose={() => { setLast(open); setOpen(null); }}
          onDeleted={() => { setOpen(null); notices.show('success', pt.logDeleted); }} />
      </div>
    );
  }
  return (
    <div className="admin-stack">
      <LogTable filter={filter} onFilter={setFilter} last={last} onOpen={setOpen} />
      <CsvPreview />
    </div>
  );
}

/** Its dates, who reported it and who wrote it. */
function useFacts() {
  const { t, pt, locale } = useApp();
  return (log: ManagedLog) => [
    [log.startDate, log.endDate].filter(Boolean).map((date) => formatLogDate(date, locale)).join(' – '),
    log.reportingTraveller && formatTranslation(pt.reportedBy, { name: log.reportingTraveller }),
    log.authorName && formatTranslation(t.logsAuthor, { name: log.authorName }),
  ].filter(Boolean).join(' · ');
}

function LogTable({ filter, onFilter, last, onOpen }: { filter: Filter; onFilter: (filter: Filter) => void; last: string | null; onOpen: (id: string) => void }) {
  const admin = useApp();
  const { t, pt, locale } = admin;
  const [page, setPage] = useState<AdminLogPage | null>(null);
  const [loading, setLoading] = useState(false);
  const notices = usePageNotices();
  const factsOf = useFacts();
  const lastButton = useRef<HTMLButtonElement>(null);
  const shown = page !== null;
  useEffect(() => { if (shown) lastButton.current?.focus(); }, [shown]);

  useEffect(() => {
    const controller = new AbortController();
    // The counts stay in the filter meanwhile.
    listAdminLogs(filter, null, controller.signal).then(setPage)
      .catch((error: unknown) => { if (!controller.signal.aborted) notices.show('error', errorMessage(error, admin)); });
    return () => controller.abort();
  }, [filter]);

  async function loadMore(before: AdminLogPage) {
    setLoading(true);
    try {
      const next = await listAdminLogs(filter, before.nextCursor);
      setPage((now) => (now === before ? { ...next, items: [...before.items, ...next.items] } : now));
    } catch (error) {
      notices.show('error', errorMessage(error, admin));
    } finally {
      setLoading(false);
    }
  }

  const number = (value: number) => new Intl.NumberFormat(locale).format(value);
  return (
    <section className="admin-panel" aria-labelledby="operations-logs-title">
      <h2 id="operations-logs-title">{t.tabLogs}</h2>
      <p>{t.logsIntro}</p>
      <div className="admin-toolbar">
        <label className="field">
          <span>{pt.status}</span>
          <select value={filter} onChange={(event) => onFilter(event.target.value as Filter)}>
            {FILTERS.map((status) => {
              const label = status === 'any' ? pt.anyStatus : pt[`status.${status}`];
              return <option key={status} value={status}>{page ? `${label} (${number(page.counts[status])})` : label}</option>;
            })}
          </select>
        </label>
      </div>
      {page && page.counts.draft > 0 && <p className="field-help">{formatTranslation(t.logsDraftsHidden, { count: number(page.counts.draft) })}</p>}
      {!page && <p className="loading-note" role="status">{t.loading}</p>}
      {page?.items.length === 0 && <p>{t.logsEmpty}</p>}
      {page && page.items.length > 0 && (
        <ul className="member-list">
          {page.items.map((log) => (
            <li key={log.id} className="member-row">
              <div className="chips"><StatusChips t={pt} log={log} /><LogChips t={pt} log={log} /></div>
              <div className="member-summary">
                <strong>{log.title || pt.untitled}</strong>
                <span className="member-meta">{factsOf(log)}</span>
              </div>
              <div className="form-actions">
                <button ref={log.id === last ? lastButton : undefined} type="button" className="button button-secondary"
                  aria-label={`${t.logsView}: ${log.title || pt.untitled}`} onClick={() => onOpen(log.id)}>
                  {t.logsView}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {page?.nextCursor && (
        <div className="form-actions">
          <button type="button" className="button button-secondary" disabled={loading} onClick={() => void loadMore(page)}>{pt.loadMore}</button>
        </div>
      )}
    </section>
  );
}

/** One log as its page has it, with the steps of the review. */
function ReviewedLog({ id, onClose, onDeleted }: { id: string; onClose: () => void; onDeleted: () => void }) {
  const admin = useApp();
  const { t, pt, locale, timeZoneOffset } = admin;
  const [log, setLog] = useState<ManagedLogDetails | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const factsOf = useFacts();
  const heading = useRef<HTMLHeadingElement>(null);

  const load = useCallback(async () => {
    try {
      setLog(await getAdminLog(id));
      setFailure(null);
    } catch (error) {
      setFailure(error);
    }
  }, [id]);
  useEffect(() => { void load(); }, [load]);
  const shown = log !== null;
  useEffect(() => { if (shown) heading.current?.focus(); }, [shown]);

  const actions = useLogActions({
    t: pt, log, asAdmin: true, onStale: load,
    onChanged: (after) => { if (after) setLog(after); else onDeleted(); },
  });

  return (
    <section className="admin-panel" aria-labelledby={log ? 'operations-log-title' : undefined}>
      <div className="form-actions">
        <button type="button" className="button button-secondary" onClick={onClose}>{pt.backToLogs}</button>
      </div>
      {failure !== null && <p className="error-note" role="alert">{errorMessage(failure, admin)}</p>}
      {!log && failure === null && <p className="loading-note" role="status">{t.loading}</p>}
      {log && failure === null && (
        <>
          <h2 id="operations-log-title" ref={heading} tabIndex={-1}>{log.title || pt.untitled}</h2>
          <div className="chips"><StatusChips t={pt} log={log} /><LogChips t={pt} log={log} /></div>
          <p>{factsOf(log)} · {pt.stardateLabel} {agtStardate(log.startDate)}</p>
          <ActionBar t={pt} label={pt.articleActions}>{actions.buttons}</ActionBar>
          <LatestNote t={pt} log={log} />
          <LogProposal t={pt} log={log} locale={locale} offsetMinutes={timeZoneOffset} headingLevel={3} />
          <PlainText>{log.body}</PlainText>
          <LogImages t={pt} images={log.images.map(adminImage)} />
          <LogDetails t={pt} log={readableLog(log)} headingLevel={3} />
          <History t={pt} locale={locale} offsetMinutes={timeZoneOffset} headingLevel={3}
            steps={log.events.map(({ action, ...step }) => ({ ...step, label: pt[`event.${action}`] }))} />
          {actions.question}
        </>
      )}
    </section>
  );
}
