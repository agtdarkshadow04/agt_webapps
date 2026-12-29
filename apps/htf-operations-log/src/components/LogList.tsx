import { useEffect, useState } from 'react';
import { errorText } from '@agt/core/lib/errors';
import { formatTranslation } from '@agt/core/lib/translations';
import { Card, CardList } from '@agt/core/ui/Cards';
import { TitleBar } from '@agt/core/ui/TitleBar';
import { usePageNotices } from '@agt/core/ui/usePageNotices';
import { listLogs } from '../lib/logApi';
import { agtStardate } from '../lib/logFields';
import type { LogPage, OperationsLog } from '../lib/logs';
import { formatLogDate, logExcerpt, logPlaces } from '../lib/logView';
import { logHref } from '../lib/pages';
import type { Translations } from '../translations';
import { LogChips } from './LogChips';

interface LogListProps {
  t: Translations;
  locale: string;
  onOpen: (id: string) => void;
}

/** The front page: every published log, the newest first, a page at a time. */
export function LogList({ t, locale, onOpen }: LogListProps) {
  const [page, setPage] = useState<LogPage | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [loading, setLoading] = useState(false);
  const notices = usePageNotices();

  useEffect(() => {
    const controller = new AbortController();
    listLogs(null, controller.signal).then(setPage)
      .catch((error: unknown) => { if (!controller.signal.aborted) setFailure(error); });
    return () => controller.abort();
  }, []);

  async function loadMore(shown: LogPage) {
    setLoading(true);
    notices.clear();
    try {
      const next = await listLogs(shown.nextCursor);
      setPage({ ...next, items: [...shown.items, ...next.items] });
    } catch (error) {
      notices.show('error', errorText(error, t));
    } finally {
      setLoading(false);
    }
  }

  return (
    <section aria-labelledby="logs-title">
      <TitleBar id="logs-title" title={t.archiveHeading} />
      <p className="home-intro">{t.pageIntro}</p>
      {failure !== null && <p className="error-note" role="alert">{errorText(failure, t)}</p>}
      {!page && failure === null && <p className="loading-note" role="status">{t.loading}</p>}
      {page?.items.length === 0 && <p>{t.noLogsYet}</p>}
      {page && page.items.length > 0 && (
        <>
          <p className="list-count" role="status">{formatTranslation(t.logCount, { count: new Intl.NumberFormat(locale).format(page.total) })}</p>
          <CardList>{page.items.map((log) => <LogCard key={log.id} t={t} locale={locale} log={log} onOpen={onOpen} />)}</CardList>
        </>
      )}
      {page?.nextCursor && (
        <button type="button" className="button button-secondary" disabled={loading} onClick={() => void loadMore(page)}>{t.loadMore}</button>
      )}
    </section>
  );
}

function LogCard({ t, locale, log, onOpen }: LogListProps & { log: OperationsLog }) {
  const places = logPlaces(log);
  return (
    <Card title={log.title} href={logHref(log.id)} onOpen={() => onOpen(log.id)} image={log.images[0]?.url} chips={<LogChips t={t} log={log} />}
      facts={(
        <>
          <time dateTime={log.startDate}>{formatLogDate(log.startDate, locale)}</time>
          {` · ${formatTranslation(t.stardate, { stardate: agtStardate(log.startDate) })} · ${formatTranslation(t.reportedBy, { name: log.reportingTraveller })}`}
          {places.length > 0 && <><br />{places.join(' › ')}</>}
        </>
      )}>
      <p>{logExcerpt(log.body)}</p>
    </Card>
  );
}
