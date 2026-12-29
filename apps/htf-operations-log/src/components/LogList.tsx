import { useEffect, useState } from 'react';
import { errorText } from '@agt/core/lib/errors';
import { formatTranslation } from '@agt/core/lib/translations';
import { ActionBar } from '@agt/core/ui/ActionBar';
import { Card, CardList } from '@agt/core/ui/Cards';
import { Chip } from '@agt/core/ui/Chip';
import { ActiveFilters, FiltersButton } from '@agt/core/ui/Filters';
import { ShieldCheckIcon } from '@agt/core/ui/Icons';
import { QuietButton } from '@agt/core/ui/QuietButton';
import { SearchField } from '@agt/core/ui/SearchField';
import { TitleBar } from '@agt/core/ui/TitleBar';
import type { Fact } from '@agt/core/ui/TitleBar';
import { usePageNotices } from '@agt/core/ui/usePageNotices';
import { getNameRecord, listLogs } from '../lib/logApi';
import { agtStardate } from '../lib/logFields';
import { isMembersOnly, namePageOf } from '../lib/logSearch';
import type { LogFilters, NamePage } from '../lib/logSearch';
import type { ManagedLog, NameRecord, OperationsLog } from '../lib/logs';
import { formatLogDate, logExcerpt, logPlaces, readableLog } from '../lib/logView';
import { logHref, viewHref } from '../lib/pages';
import { listManagedLogs } from '../lib/writingApi';
import type { Translations } from '../translations';
import { LogChips, StatusChips } from './LogChips';
import { LogDates } from './LogDates';
import { LogFiltersDialog, describeFilters } from './LogFiltersDialog';
import { NameLink, withName } from './NameLinks';

/** A log of the list. Only a member's own list and the reviewers' say where each log stands. */
type ListedLog = OperationsLog & Partial<Pick<ManagedLog, 'status' | 'proposalStatus'>>;
interface ListPage { items: ListedLog[]; nextCursor: string | null; total: number }

async function loadPage(filters: LogFilters, cursor: string | null, signal?: AbortSignal): Promise<ListPage> {
  if (!isMembersOnly(filters)) return listLogs(filters, cursor, signal);
  const page = await listManagedLogs(filters, cursor, signal);
  return { ...page, items: page.items.map((log) => ({ ...readableLog(log), status: log.status, proposalStatus: log.proposalStatus })) };
}

interface LogListProps {
  t: Translations;
  locale: string;
  /** The search and the filters that the address names. A name alone makes this the name's page. */
  filters: LogFilters;
  isMember: boolean;
  /** How many logs and changes wait for the reader's review; null for whoever does not review. */
  toReview: number | null;
  onFilters: (filters: LogFilters) => void;
  onOpen: (id: string) => void;
  onName: (page: NamePage) => void;
  pinned: boolean;
  onPin: (pinned: boolean) => void;
}

/**
 * The archive: the published logs, the newest first, a page at a time, with a search and filters. Filtered by status or
 * author, it is a member's own list, or the reviewers'.
 */
export function LogList({ t, locale, filters, isMember, toReview, onFilters, onOpen, onName, pinned, onPin }: LogListProps) {
  const [page, setPage] = useState<ListPage | null>(null);
  const [record, setRecord] = useState<NameRecord | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [loading, setLoading] = useState(false);
  const [words, setWords] = useState(filters.q);
  const [filtering, setFiltering] = useState(false);
  const notices = usePageNotices();
  const named = namePageOf(filters);
  const address = viewHref({ kind: 'home', filters });

  useEffect(() => {
    const controller = new AbortController();
    setPage(null);
    setRecord(null);
    setFailure(null);
    setLoading(false);
    setWords(filters.q);
    Promise.all([loadPage(filters, null, controller.signal), named && getNameRecord(named, controller.signal)])
      .then(([logs, found]) => { setPage(logs); setRecord(found); })
      .catch((error: unknown) => { if (!controller.signal.aborted) setFailure(error); });
    return () => controller.abort();
  }, [address]);

  async function loadMore(shown: ListPage) {
    setLoading(true);
    notices.clear();
    try {
      const next = await loadPage(filters, shown.nextCursor);
      // Unless the reader has searched for something else meanwhile.
      setPage((now) => (now === shown ? { ...next, items: [...shown.items, ...next.items] } : now));
    } catch (error) {
      notices.show('error', errorText(error, t));
    } finally {
      setLoading(false);
    }
  }

  const change = (change: Partial<LogFilters>) => onFilters({ ...filters, q: words.trim(), ...change });
  const active = describeFilters(t, locale, filters).map((filter) => ({ ...filter, onRemove: () => change({ [filter.key]: '' }) }));
  const reviewing = filters.status === 'submitted' && !filters.author;
  let nothing = t.noLogsYet;
  if (isMembersOnly(filters)) nothing = t.noManagedLogs;
  else if (named) nothing = formatTranslation(t.recordNone, { name: named.name });
  else if (filters.q || active.length > 0) nothing = t.noMatches;

  return (
    <section aria-labelledby="logs-title">
      {named
        ? <TitleBar id="logs-title" title={record?.name ?? named.name} chips={<Chip>{t[named.kind]}</Chip>} facts={record ? recordFacts(t, locale, named, record) : []} />
        : <TitleBar id="logs-title" title={t.archiveHeading} />}
      {!named && <p className="home-intro">{t.pageIntro}</p>}
      <ActionBar t={t} label={t.listActions} pinned={pinned} onPin={onPin}
        end={<span className="list-count" role="status">{page ? formatTranslation(t.logCount, { count: new Intl.NumberFormat(locale).format(page.total) }) : ''}</span>}>
        <SearchField label={t.searchLogs} words={words} onWords={setWords} onSearch={() => change({})} />
        {toReview !== null && (
          <QuietButton icon={<ShieldCheckIcon />} label={toReview ? formatTranslation(t.countedLink, { label: t.moderation, count: toReview }) : t.moderation}
            count={toReview} aria-pressed={reviewing} onClick={() => change({ status: reviewing ? '' : 'submitted', author: '' })} />
        )}
        <FiltersButton t={t} count={active.length} open={filtering} onOpen={() => setFiltering(true)} />
        <ActiveFilters t={t} filters={active} />
      </ActionBar>
      {failure !== null && <p className="error-note" role="alert">{errorText(failure, t)}</p>}
      {!page && failure === null && <p className="loading-note" role="status">{t.loading}</p>}
      {page?.items.length === 0 && <p>{nothing}</p>}
      {page && page.items.length > 0 && (
        <CardList>{page.items.map((log) => <LogCard key={log.id} t={t} locale={locale} log={log} onOpen={onOpen} onName={onName} />)}</CardList>
      )}
      {page?.nextCursor && (
        <button type="button" className="button button-secondary" disabled={loading} onClick={() => void loadMore(page)}>{t.loadMore}</button>
      )}
      {filtering && (
        <LogFiltersDialog t={t} filters={filters} isMember={isMember} onClose={() => setFiltering(false)}
          onApply={({ q: _was, ...chosen }) => { setFiltering(false); change(chosen); }} />
      )}
    </section>
  );
}

/** What the logs say about a traveller or a civilization. */
function recordFacts(t: Translations, locale: string, { kind }: NamePage, record: NameRecord): Fact[] {
  const count = (value: number) => new Intl.NumberFormat(locale).format(value);
  return [
    ...(kind === 'traveller' ? [{ label: t.recordReported, value: count(record.reported) }] : []),
    { label: t.recordMentioned, value: count(record.mentioned) },
    { label: t.recordPeriod, value: <LogDates dates={record.firstDate === record.lastDate ? [record.firstDate] : [record.firstDate, record.lastDate]} locale={locale} /> },
  ];
}

function LogCard({ t, locale, log, onOpen, onName }: Pick<LogListProps, 't' | 'locale' | 'onOpen' | 'onName'> & { log: ListedLog }) {
  const places = logPlaces(log);
  return (
    <Card title={log.title || t.untitled} href={logHref(log.id)} onOpen={() => onOpen(log.id)} image={log.images[0]?.url}
      chips={(
        <>
          {log.status && <StatusChips t={t} log={{ status: log.status, proposalStatus: log.proposalStatus ?? null }} />}
          <LogChips t={t} log={log} />
        </>
      )}
      facts={(
        <>
          <time dateTime={log.startDate}>{formatLogDate(log.startDate, locale)}</time>
          {` · ${formatTranslation(t.stardate, { stardate: agtStardate(log.startDate) })}`}
          {log.reportingTraveller && <> · {withName(t.reportedBy, <NameLink kind="traveller" name={log.reportingTraveller} onName={onName} />)}</>}
          {places.length > 0 && <><br />{places.join(' › ')}</>}
        </>
      )}>
      <p>{logExcerpt(log.body)}</p>
    </Card>
  );
}
