import { useEffect, useState } from 'react';
import { formatTimestamp } from '@agt/core/lib/datetime';
import { errorText } from '@agt/core/lib/errors';
import { formatTranslation } from '@agt/core/lib/translations';
import { Card, CardList } from '@agt/core/ui/Cards';
import { ConfirmDialog } from '@agt/core/ui/Dialog';
import { FormField } from '@agt/core/ui/FormField';
import { TitleBar } from '@agt/core/ui/TitleBar';
import { usePageNotices } from '@agt/core/ui/usePageNotices';
import type { MemberStats, QuizResultRecord } from '../lib/api';
import { formatNumber, formatPercent } from '../lib/format';
import { categoryHref } from '../lib/pages';
import { clearResults, getMemberStats, listResults } from '../lib/quizApi';
import type { Translations } from '../translations';
import { Numbers, Streak } from './Numbers';
import { MyRankedNumbers } from './RankedParts';

interface ScoresPageProps {
  t: Translations;
  locale: string;
  offsetMinutes: number;
  /** By its short name. */
  onCategory: (shortName: string) => void;
}

/** A member's own results: how they do in each category, and every quiz they finished. */
export function ScoresPage({ t, locale, offsetMinutes, onCategory }: ScoresPageProps) {
  const [stats, setStats] = useState<MemberStats | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [clearing, setClearing] = useState(false);
  const notices = usePageNotices();

  useEffect(() => {
    const controller = new AbortController();
    getMemberStats(controller.signal).then(setStats).catch((error: unknown) => { if (!controller.signal.aborted) setFailure(error); });
    return () => controller.abort();
  }, []);

  async function clear() {
    setClearing(false);
    try {
      await clearResults();
      setStats((now) => now && { ...now, categories: [] });
      notices.show('success', t.historyCleared);
    } catch (error) {
      notices.show('error', errorText(error, t));
    }
  }
  return (
    <section aria-labelledby="scores-title">
      <TitleBar id="scores-title" title={t.myScores} />
      <p className="home-intro">{t.scoresIntro}</p>
      {failure !== null && <p className="error-note" role="alert">{errorText(failure, t)}</p>}
      {!stats && failure === null && <p className="loading-note" role="status">{t.loading}</p>}
      {stats?.dailyStreak && (
        <section aria-labelledby="streak-title">
          <h2 id="streak-title">{t.daily}</h2>
          <Streak t={t} locale={locale} streak={stats.dailyStreak} />
          <p className="row-facts">{t.dailyStreakHelp}</p>
        </section>
      )}
      {stats?.ranked && (
        <section aria-labelledby="ranked-title">
          <h2 id="ranked-title">{t.rankedTitle}</h2>
          <MyRankedNumbers t={t} locale={locale} mine={stats.ranked} />
          {stats.ranked.history.length > 0 && (
            <>
              <h3>{t.latestRuns}</h3>
              <ol className="plain-rows">
                {stats.ranked.history.map(({ id, forfeited, score, correctCount, countedCount, finishedAt }) => (
                  <li key={id}>
                    <p>{formatTranslation(t.rankedRunScore, { score: formatNumber(score, locale), correct: formatNumber(correctCount, locale), total: formatNumber(countedCount, locale) })}</p>
                    <p className="row-facts">
                      <time dateTime={finishedAt}>{formatTimestamp(finishedAt, locale, offsetMinutes)}</time>
                      {forfeited && <>{' · '}{t.rankedForfeited}</>}
                    </p>
                  </li>
                ))}
              </ol>
            </>
          )}
        </section>
      )}
      {stats && stats.categories.length > 0 && (
        <section aria-labelledby="by-category-title">
          <h2 id="by-category-title">{t.scoresByCategory}</h2>
          <CardList>
            {stats.categories.map((category) => (
              <Card key={category.categoryId} title={category.categoryName} href={categoryHref(category.shortName)} onOpen={() => onCategory(category.shortName)}
                facts={<>{t.lastPlayed}: {formatTimestamp(category.lastPlayedAt, locale, offsetMinutes)}</>}>
                <Numbers items={[
                  [t.plays, formatNumber(category.plays, locale)],
                  [t.bestScore, formatPercent(category.bestPercent, locale)],
                  [t.averageScore, formatPercent(category.averagePercent, locale)],
                ]} />
                <Trend t={t} locale={locale} percents={category.recentPercents} />
              </Card>
            ))}
          </CardList>
        </section>
      )}
      {stats && <History key={stats.categories.length} t={t} locale={locale} offsetMinutes={offsetMinutes} categories={stats.categories} onClear={() => setClearing(true)} />}
      {clearing && (
        <ConfirmDialog title={t.clearHistoryTitle} text={t.clearHistoryText} confirmLabel={t.clearHistory} cancelLabel={t.cancel}
          onConfirm={() => void clear()} onCancel={() => setClearing(false)} />
      )}
    </section>
  );
}

/** The latest results as bars, the oldest first; one alone shows nothing new. */
function Trend({ t, locale, percents }: { t: Translations; locale: string; percents: number[] }) {
  if (percents.length < 2) return null;
  const label = formatTranslation(t.scoreTrend, {
    count: formatNumber(percents.length, locale), first: formatPercent(percents[0], locale), last: formatPercent(percents.at(-1)!, locale),
  });
  return (
    <div className="score-trend" role="img" aria-label={label}>
      {percents.map((percent, index) => <span key={index} style={{ height: `${Math.max(percent, 3)}%` }} />)}
    </div>
  );
}

interface HistoryProps extends Pick<ScoresPageProps, 't' | 'locale' | 'offsetMinutes'> {
  categories: MemberStats['categories'];
  onClear: () => void;
}

function History({ t, locale, offsetMinutes, categories, onClear }: HistoryProps) {
  const [categoryId, setCategoryId] = useState('');
  const [items, setItems] = useState<QuizResultRecord[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [loading, setLoading] = useState(false);
  const lengths = { short: t.quizShort, long: t.quizLong, all: t.quizAll };

  useEffect(() => {
    const controller = new AbortController();
    setItems(null);
    setFailure(null);
    listResults(categoryId, null, controller.signal).then((page) => { setItems(page.items); setNext(page.nextCursor); })
      .catch((error: unknown) => { if (!controller.signal.aborted) setFailure(error); });
    return () => controller.abort();
  }, [categoryId]);

  async function loadMore(shown: QuizResultRecord[]) {
    setLoading(true);
    setFailure(null);
    try {
      const page = await listResults(categoryId, next);
      setItems([...shown, ...page.items]);
      setNext(page.nextCursor);
    } catch (error) {
      setFailure(error);
    } finally {
      setLoading(false);
    }
  }
  return (
    <section aria-labelledby="history-title">
      <h2 id="history-title">{t.scoreHistory}</h2>
      {categories.length > 1 && (
        <FormField label={t.category}>
          {(control) => (
            <select {...control} value={categoryId} disabled={loading} onChange={(event) => setCategoryId(event.target.value)}>
              <option value="">{t.everyCategory}</option>
              {categories.map((category) => <option key={category.categoryId} value={category.categoryId} lang="en">{category.categoryName}</option>)}
            </select>
          )}
        </FormField>
      )}
      {failure !== null && <p className="error-note" role="alert">{errorText(failure, t)}</p>}
      {!items && failure === null && <p className="loading-note" role="status">{t.loading}</p>}
      {items?.length === 0 && <p>{t.noScores}</p>}
      {items && items.length > 0 && (
        <>
          <ol className="plain-rows">
            {items.map((result) => (
              <li key={result.id}>
                <p><strong lang="en">{result.categoryName}</strong>{' · '}{lengths[result.length]}</p>
                <p>{formatTranslation(t.historyScore, { score: formatNumber(result.score, locale), total: formatNumber(result.total, locale), percent: formatPercent(result.percent, locale) })}</p>
                <p className="row-facts"><time dateTime={result.finishedAt}>{formatTimestamp(result.finishedAt, locale, offsetMinutes)}</time></p>
              </li>
            ))}
          </ol>
          <div className="form-actions">
            {next && <button className="button button-secondary" type="button" disabled={loading} onClick={() => void loadMore(items)}>{t.loadMore}</button>}
            <button className="button button-secondary danger" type="button" onClick={onClear}>{t.clearHistory}</button>
          </div>
        </>
      )}
    </section>
  );
}
