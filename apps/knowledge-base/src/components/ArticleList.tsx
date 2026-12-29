import { useEffect, useState } from 'react';
import { ApiError } from '@agt/core/lib/client';
import { formatTimestamp } from '@agt/core/lib/datetime';
import { errorText } from '@agt/core/lib/errors';
import { formatTranslation } from '@agt/core/lib/translations';
import { ActionBar } from '@agt/core/ui/ActionBar';
import { ActiveFilters, FiltersButton } from '@agt/core/ui/Filters';
import { SafeImage } from '@agt/core/ui/Markdown';
import { NavLink } from '@agt/core/ui/NavLink';
import { SearchField } from '@agt/core/ui/SearchField';
import { TitleBar } from '@agt/core/ui/TitleBar';
import { usePageNotices } from '@agt/core/ui/usePageNotices';
import { listArticles } from '../lib/articleApi';
import { LIST_SORTS, isListSort, sortOf } from '../lib/articleList';
import type { ArticlePage, ListQuery, ListSort } from '../lib/articleList';
import type { ArticleListItem } from '../lib/articles';
import type { SecurityLevel } from '@agt/core/lib/members';
import { articleHref, viewHref } from '../lib/pages';
import type { Tag } from '../lib/tags';
import type { Translations } from '../translations';
import { ArticleChips } from './ArticleChips';
import { ListFiltersDialog, describeFilters } from './ListFilters';
import { TagChip } from './TagChip';

interface ArticleListProps {
  t: Translations;
  locale: string;
  offsetMinutes: number;
  title: string;
  subtitle: string;
  /** Every tag, or null until they are loaded. */
  tags: Tag[] | null;
  /** Counts the changes to tags, after which the articles look different. */
  revision: number;
  /** The reader's level. */
  maxLevel: SecurityLevel;
  /** Rows instead of cards. */
  rows: boolean;
  /** The search, filters and order that the address names. */
  query: ListQuery;
  onQuery: (query: ListQuery) => void;
  onOpen: (id: string) => void;
  onSignIn: () => void;
  pinned: boolean;
  onPin: (pinned: boolean) => void;
}

type SortName = `${ListSort['sort']}.${ListSort['order']}`;
const nameOf = ({ sort, order }: ListSort) => `${sort}.${order}` as Exclude<SortName, 'relevance.asc'>;

/** The front page: the articles the reader may read, a page at a time, with a search, filters and an order. */
export function ArticleList({ t, locale, offsetMinutes, title, subtitle, tags, revision, maxLevel, rows, query, onQuery, onOpen, onSignIn, pinned, onPin }: ArticleListProps) {
  const [page, setPage] = useState<ArticlePage | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [loading, setLoading] = useState(false);
  const [words, setWords] = useState(query.q);
  const [filtering, setFiltering] = useState(false);
  const notices = usePageNotices();
  const address = viewHref({ kind: 'home', list: query });

  useEffect(() => {
    const controller = new AbortController();
    setPage(null);
    setFailure(null);
    setLoading(false);
    setWords(query.q);
    listArticles(query, null, controller.signal).then(setPage)
      .catch((error: unknown) => { if (!controller.signal.aborted) setFailure(error); });
    return () => controller.abort();
  }, [address, revision]);

  async function loadMore(shown: ArticlePage) {
    setLoading(true);
    notices.clear();
    try {
      const next = await listArticles(query, shown.nextCursor);
      // Unless the reader has searched for something else meanwhile.
      setPage((now) => (now === shown ? { ...next, items: [...shown.items, ...next.items] } : now));
    } catch (error) {
      notices.show('error', errorText(error, t));
    } finally {
      setLoading(false);
    }
  }

  // Taking the words away brings back the usual order: a best match needs words.
  const change = (change: Partial<ListQuery>) => {
    const next = { ...query, q: words.trim(), ...change };
    onQuery({ ...next, sort: next.sort && isListSort(next.sort, next.q) ? next.sort : null });
  };

  const filters = describeFilters(t, query, tags).map((filter) => ({ ...filter, onRemove: () => change({ [filter.key]: null }) }));
  const heading = <TitleBar id="articles-title" title={title} />;
  if (failure instanceof ApiError && failure.code === 'public_browsing_closed') {
    return (
      <section aria-labelledby="articles-title">
        {heading}
        <p>{t['error.public_browsing_closed']}</p>
        <p><NavLink className="back-link" href={viewHref({ kind: 'login' })} onNavigate={onSignIn}>{t.signIn}</NavLink></p>
      </section>
    );
  }
  return (
    <section aria-labelledby="articles-title">
      {heading}
      <p className="home-intro">{subtitle}</p>
      <ActionBar t={t} label={t.listActions} pinned={pinned} onPin={onPin}
        end={<span className="list-count" role="status">{page ? formatTranslation(t.articleCount, { count: new Intl.NumberFormat(locale).format(page.total) }) : ''}</span>}>
        <SearchField label={t.searchArticles} words={words} onWords={setWords} onSearch={() => change({})} />
        <FiltersButton t={t} count={filters.length} open={filtering} onOpen={() => setFiltering(true)} />
        <select className="list-sort" aria-label={t.sortBy} value={nameOf(sortOf(query))}
          onChange={(event) => change({ sort: LIST_SORTS.find((sort) => nameOf(sort) === event.target.value)! })}>
          {LIST_SORTS.filter((sort) => isListSort(sort, query.q)).map((sort) => <option key={nameOf(sort)} value={nameOf(sort)}>{t[`sort.${nameOf(sort)}`]}</option>)}
        </select>
        <ActiveFilters t={t} filters={filters} />
      </ActionBar>
      {failure !== null && <p className="error-note" role="alert">{errorText(failure, t)}</p>}
      {!page && failure === null && <p className="loading-note" role="status">{t.loading}</p>}
      {page?.items.length === 0 && <p>{query.q || filters.length > 0 ? t.nothingFound : t.noArticles}</p>}
      {page && page.items.length > 0 && (
        <ul className={rows ? 'article-list is-rows' : 'article-list'}>
          {page.items.map((article) => <ArticleCard key={article.id} t={t} locale={locale} offsetMinutes={offsetMinutes} article={article} onOpen={onOpen} />)}
        </ul>
      )}
      {page?.nextCursor && (
        <button type="button" className="button button-secondary" disabled={loading} onClick={() => void loadMore(page)}>{t.loadMore}</button>
      )}
      {filtering && (
        <ListFiltersDialog t={t} filters={query} tags={tags} maxLevel={maxLevel} onClose={() => setFiltering(false)}
          onApply={(chosen) => { setFiltering(false); change(chosen); }} />
      )}
    </section>
  );
}

function ArticleCard({ t, locale, offsetMinutes, article, onOpen }: Pick<ArticleListProps, 't' | 'locale' | 'offsetMinutes' | 'onOpen'> & { article: ArticleListItem }) {
  return (
    <li className="article-card">
      {article.thumbnail && <SafeImage key={article.thumbnail} className="thumbnail" src={article.thumbnail} fallbackAlt="" />}
      <h2><NavLink href={articleHref(article.id)} onNavigate={() => onOpen(article.id)}>{article.title}</NavLink></h2>
      <div className="chips"><ArticleChips t={t} article={article} /></div>
      <p>{article.excerpt}</p>
      {article.tags.length > 0 && <div className="chips">{article.tags.map((tag) => <TagChip key={tag.id} tag={tag} />)}</div>}
      <p className="article-card-facts">
        {t.updated} <time dateTime={article.updatedAt}>{formatTimestamp(article.updatedAt, locale, offsetMinutes)}</time> · {article.updatedBy}
      </p>
    </li>
  );
}
