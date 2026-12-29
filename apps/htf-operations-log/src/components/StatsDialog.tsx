import { useEffect, useState } from 'react';
import { errorText } from '@agt/core/lib/errors';
import { formatTranslation } from '@agt/core/lib/translations';
import { Dialog } from '@agt/core/ui/Dialog';
import { ChartIcon } from '@agt/core/ui/Icons';
import { StatTable, Stats } from '@agt/core/ui/StatTable';
import type { StatRow } from '@agt/core/ui/StatTable';
import { getLogStats } from '../lib/logApi';
import { EVERY_LOG } from '../lib/logSearch';
import type { LogFilters } from '../lib/logSearch';
import type { Count, LogStats, TopCounts } from '../lib/logs';
import { viewHref } from '../lib/pages';
import type { Translations } from '../translations';

interface StatsDialogProps {
  t: Translations;
  locale: string;
  /** Opens the logs that a row counts. */
  onFilters: (filters: LogFilters) => void;
  onClose: () => void;
}

/** How many logs have been published, by what is known of them. */
export function StatsDialog({ t, locale, onFilters, onClose }: StatsDialogProps) {
  const [stats, setStats] = useState<LogStats | null>(null);
  const [failure, setFailure] = useState<unknown>(null);

  useEffect(() => {
    const controller = new AbortController();
    getLogStats(controller.signal).then(setStats)
      .catch((error: unknown) => { if (!controller.signal.aborted) setFailure(error); });
    return () => controller.abort();
  }, []);

  const format = (value: number) => new Intl.NumberFormat(locale).format(value);
  const row = ({ key, count }: Count, label: string, chosen: Partial<LogFilters>): StatRow => {
    const filters = { ...EVERY_LOG, ...chosen };
    return count > 0 ? { key, label, count, href: viewHref({ kind: 'home', filters }), onOpen: () => onFilters(filters) } : { key, label, count };
  };
  const topNote = ({ rows, distinct }: TopCounts) =>
    (distinct > rows.length ? formatTranslation(t.statsTopNote, { shown: format(rows.length), count: format(distinct) }) : undefined);
  const name = (list: 'significance' | 'eventType', value: string) => t[`${list}.${value}` as keyof Translations] ?? value;
  const shared = { counted: t.recordLogs, empty: t.noLogsYet };

  return (
    <Dialog t={t} id="stats-dialog" title={t.statistics} icon={<ChartIcon />} onClose={onClose}>
      {failure !== null && <p className="error-note" role="alert">{errorText(failure, t)}</p>}
      {!stats && failure === null && <p className="loading-note" role="status">{t.loading}</p>}
      {stats && (
        <Stats intro={t.statsIntro} total={formatTranslation(t.statsTotal, { count: format(stats.total) })}>
          <StatTable id="stats-years" heading={t.statsByYear} column={t.statsYear} {...shared}
            rows={stats.years.map((year) => row(year, year.key, { from: `${year.key}-01-01`, to: `${year.key}-12-31` }))} />
          <StatTable id="stats-significances" heading={t.statsBySignificance} column={t.significance} {...shared}
            rows={stats.significances.map((value) => row(value, name('significance', value.key), { significance: value.key }))} />
          <StatTable id="stats-event-types" heading={t.statsByEventType} column={t.eventType} {...shared}
            rows={stats.eventTypes.map((value) => row(value, name('eventType', value.key), { eventType: value.key }))} />
          <StatTable id="stats-regions" heading={t.statsByRegion} column={t.region} {...shared} note={topNote(stats.regions)}
            rows={stats.regions.rows.map((value) => row(value, value.key, { region: value.key }))} />
          <StatTable id="stats-travellers" heading={t.statsByTraveller} column={t.statsReporter} {...shared} note={topNote(stats.travellers)}
            rows={stats.travellers.rows.map((value) => row(value, value.key, { traveller: value.key }))} />
        </Stats>
      )}
    </Dialog>
  );
}
