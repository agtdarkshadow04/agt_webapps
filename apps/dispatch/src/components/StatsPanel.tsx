import { useEffect, useState } from 'react';
import { emptyFilters } from '../lib/articleList';
import type { ListFilters } from '../lib/articleList';
import { getArticleStats } from '../lib/articleApi';
import type { ArticleStats } from '../lib/articleApi';
import { formatMonth, monthRange } from '../lib/articles';
import { isAbortError } from '@agt/core/lib/client';
import { errorText } from '@agt/core/lib/errors';
import { authorHref, searchHref } from '../lib/pages';
import { formatTranslation } from '../translations';
import type { Translations } from '../translations';
import { StatTable, Stats } from '@agt/core/ui/StatTable';
import type { StatRow } from '@agt/core/ui/StatTable';

type StatsState = { kind: 'loading' } | { kind: 'error'; error: unknown } | { kind: 'ready'; stats: ArticleStats };

interface StatsPanelProps {
  readerKey: string;
  translations: Translations;
  locale: string;
  onSearch: (filters: ListFilters) => void;
  onOpenAuthor: (id: string) => void;
  /** Whether the reader's list has a Status filter (writers): a link then asks for Published, as the counts are. */
  publishedOnly: boolean;
}

/**
 * The Statistics dialog's content (#10, plan §6; a dialog since #55, `?page=stats` opens it): the articles the reader may read per release month, category, civilization and author,
 * as tables; each row links to the articles it counts (a search, or the author's page).
 */
export function StatsPanel({ readerKey, translations: t, locale, onSearch, onOpenAuthor, publishedOnly }: StatsPanelProps) {
  const [state, setState] = useState<StatsState>({ kind: 'loading' });
  useEffect(() => {
    const controller = new AbortController();
    setState({ kind: 'loading' });
    getArticleStats(controller.signal)
      .then((stats) => setState({ kind: 'ready', stats }))
      .catch((error: unknown) => { if (!isAbortError(error)) setState({ kind: 'error', error }); });
    return () => controller.abort();
  }, [readerKey]);

  const search = (key: string, label: string, count: number, filters: Partial<ListFilters>): StatRow => {
    // The counts are of readable published articles; a writer's list holds more unless it asks for Published.
    const all = { ...emptyFilters(), ...(publishedOnly ? { status: 'published' } : {}), ...filters };
    return { key, label, count, href: searchHref(all), onOpen: () => onSearch(all) };
  };
  const topNote = (shown: number, distinct: number) =>
    (distinct > shown ? formatTranslation(t.statsTopNote, { shown, count: distinct }) : undefined);

  if (state.kind === 'loading') return <p className="loading-note" role="status">{t.loadingStats}</p>;
  if (state.kind === 'error') return <p className="error-note" role="alert">{errorText(state.error, t)}</p>;
  if (state.stats.total === 0) return <p className="empty-note" role="status">{t.statsEmpty}</p>;
  const shared = { counted: t.statsArticles, empty: t.statsNone };
  return (
    <Stats intro={t.statsIntro} total={formatTranslation(t.statsTotal, { count: state.stats.total })}>
      <StatTable id="stats-months" heading={t.statsByMonth} column={t.statsMonth} {...shared}
        rows={state.stats.months.map((row) => search(row.month, formatMonth(row.month, locale), row.count, monthRange(row.month)))} />
      <StatTable id="stats-categories" heading={t.statsByCategory} column={t.columnCategory} {...shared}
        rows={state.stats.categories.map((row) => search(row.id ?? row.name, row.name, row.count, { category: row.id ?? '' }))} />
      <StatTable id="stats-civilizations" heading={t.statsByCivilization} column={t.searchCivilization} {...shared}
        note={[topNote(state.stats.civilizations.rows.length, state.stats.civilizations.distinct),
          state.stats.withoutCivilization > 0 ? formatTranslation(t.statsWithoutCivilization, { count: state.stats.withoutCivilization }) : '']
          .filter(Boolean).join(' ') || undefined}
        rows={state.stats.civilizations.rows.map((row) => search(row.id ?? row.name, row.name, row.count, { civilization: row.id ?? '' }))} />
      <StatTable id="stats-authors" heading={t.statsByAuthor} column={t.columnAuthor} {...shared}
        note={topNote(state.stats.authors.rows.length, state.stats.authors.distinct)}
        rows={state.stats.authors.rows.map((row, index) => {
          const authorId = row.id;
          return authorId
            ? { key: authorId, label: row.name, count: row.count, href: authorHref(authorId), onOpen: () => onOpenAuthor(authorId) }
            : { key: `former-${index}`, label: row.name, count: row.count };
        })} />
    </Stats>
  );
}
