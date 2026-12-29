import { useEffect, useState } from 'react';
import { errorText } from '@agt/core/lib/errors';
import { formatTranslation } from '@agt/core/lib/translations';
import { NavLink } from '@agt/core/ui/NavLink';
import { TitleBar } from '@agt/core/ui/TitleBar';
import { getTimeline } from '../lib/logApi';
import { agtStardate } from '../lib/logFields';
import type { TimelineYear } from '../lib/logs';
import { formatLogDate } from '../lib/logView';
import { logHref } from '../lib/pages';
import type { Translations } from '../translations';
import { LogChips } from './LogChips';

/** Every published log by the year it started. */
export function Timeline({ t, locale, onOpen }: { t: Translations; locale: string; onOpen: (id: string) => void }) {
  const [years, setYears] = useState<TimelineYear[] | null>(null);
  const [failure, setFailure] = useState<unknown>(null);

  useEffect(() => {
    const controller = new AbortController();
    getTimeline(controller.signal).then((timeline) => setYears(timeline.years))
      .catch((error: unknown) => { if (!controller.signal.aborted) setFailure(error); });
    return () => controller.abort();
  }, []);

  return (
    <section aria-labelledby="timeline-title">
      <TitleBar id="timeline-title" title={t.timeline} />
      <p className="home-intro">{t.timelineIntro}</p>
      {failure !== null && <p className="error-note" role="alert">{errorText(failure, t)}</p>}
      {!years && failure === null && <p className="loading-note" role="status">{t.loading}</p>}
      {years?.length === 0 && <p>{t.noLogsYet}</p>}
      {years && years.length > 1 && (
        <nav className="timeline-years" aria-label={t.timelineYears}>
          {years.map(({ year }) => <a key={year} href={`#year-${year}`}>{year}</a>)}
        </nav>
      )}
      {years?.map(({ year, stardateYear, logs }) => (
        <section key={year} aria-labelledby={`year-${year}`}>
          <h2 id={`year-${year}`} className="timeline-year" tabIndex={-1}>
            {formatTranslation(t.timelineYear, { year: String(year), stardate: String(stardateYear) })}
            <small>{formatTranslation(t.logCount, { count: new Intl.NumberFormat(locale).format(logs.length) })}</small>
          </h2>
          <ol className="timeline-logs">
            {logs.map((log) => (
              <li key={log.id}>
                <p className="timeline-date">
                  <time dateTime={log.startDate}>{formatLogDate(log.startDate, locale)}</time>
                  {` · ${formatTranslation(t.stardate, { stardate: agtStardate(log.startDate) })}`}
                </p>
                <NavLink href={logHref(log.id)} onNavigate={() => onOpen(log.id)}>{log.title}</NavLink>
                <div className="chips"><LogChips t={t} log={log} /></div>
              </li>
            ))}
          </ol>
        </section>
      ))}
    </section>
  );
}
