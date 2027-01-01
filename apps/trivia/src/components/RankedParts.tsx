import { formatTranslation } from '@agt/core/lib/translations';
import type { MyRanked, Standing } from '../lib/api';
import { formatNumber, formatPercent } from '../lib/format';
import { RANKED_AFTER_RUNS } from '../lib/ranked';
import type { Translations } from '../translations';
import { Numbers } from './Numbers';

interface Texts { t: Translations; locale: string }

/** Members with their ratings, the best first. One without enough runs has no rank. */
export function RankedList({ t, locale, entries }: Texts & { entries: (Standing & { rank?: number })[] }) {
  return (
    <ol className="plain-rows ranked-list">
      {entries.map(({ rank, displayName, rating, runs, accuracy }) => (
        <li key={displayName}>
          <span className="ranked-place">{rank === undefined ? '–' : formatNumber(rank, locale)}</span>
          <strong>{displayName}</strong>
          <span className="ranked-rating"><span className="sr-only">{t.rating}: </span>{formatNumber(rating, locale)}</span>
          <p className="row-facts">{t.rankedRuns}: {formatNumber(runs, locale)}{' · '}{t.accuracy}: {formatPercent(accuracy, locale)}</p>
        </li>
      ))}
    </ol>
  );
}

/** A member's own numbers of the season, and what is missing for a rank. */
export function MyRankedNumbers({ t, locale, mine: { season, rating, rank, runs, accuracy } }: Texts & { mine: MyRanked }) {
  return (
    <>
      <Numbers items={[
        [t.rating, rating === null ? '–' : formatNumber(rating, locale)],
        [t.rankLabel, rank === null ? '–' : formatNumber(rank, locale)],
        [t.rankedRuns, formatNumber(runs, locale)],
        [t.accuracy, accuracy === null ? '–' : formatPercent(accuracy, locale)],
      ]} />
      {runs < RANKED_AFTER_RUNS && <p>{formatTranslation(t.rankedRunsLeft, { count: formatNumber(RANKED_AFTER_RUNS - runs, locale) })}</p>}
      {season !== null && <p className="row-facts">{formatTranslation(t.scoresSeason, { name: season })}</p>}
    </>
  );
}
