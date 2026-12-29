/** The list of articles: how it is searched, filtered and sorted. The address of the front page and the API use the same names. */
import { SECURITY_LEVELS } from '@agt/core/lib/members';
import type { SecurityLevel } from '@agt/core/lib/members';
import { isUuidV4 } from '@agt/core/lib/validation';
import type { ArticleListItem, Flag } from './articles';

export const ARTICLE_SORTS = ['updatedAt', 'createdAt', 'title', 'relevance'] as const;
export type ArticleSort = (typeof ARTICLE_SORTS)[number];
export const SORT_ORDERS = ['asc', 'desc'] as const;
export interface ListSort { sort: ArticleSort; order: (typeof SORT_ORDERS)[number] }

/** Null for whatever a filter does not narrow. */
export interface ListFilters extends Record<Flag, boolean | null> {
  /** A tag's ID. */
  tag: string | null;
  level: SecurityLevel | null;
}
export const NO_FILTERS: ListFilters = { tag: null, level: null, pinned: null, protected: null, verified: null };
export const FLAG_FILTERS = ['pinned', 'protected', 'verified'] as const;

/** `sort` is null for the usual order. */
export interface ListQuery extends ListFilters { q: string; sort: ListSort | null }

export const activeFilters = (query: ListFilters): (keyof ListFilters)[] =>
  (Object.keys(NO_FILTERS) as (keyof ListFilters)[]).filter((name) => query[name] !== null);

export interface ArticlePage { items: ArticleListItem[]; nextCursor: string | null; total: number }

/** What the Admin's inventory shows of an article. */
export interface InventoryItem extends Pick<ArticleListItem, 'id' | 'title' | 'securityLevel' | Flag | 'updatedBy' | 'updatedAt'> { version: number }
export interface InventoryPage { items: InventoryItem[]; nextCursor: string | null; total: number }

/** How much there is. */
export interface Statistics extends Record<Flag, number> {
  articles: number;
  /** The articles of each security level, from 0 to 5. */
  levels: number[];
  versions: number;
  tags: number;
}

export const EVERY_ARTICLE: ListQuery = { ...NO_FILTERS, q: '', sort: null };

/** The orders a reader chooses from. The best match first makes sense only for a search, and only that way round. */
export const LIST_SORTS: readonly ListSort[] = [
  { sort: 'relevance', order: 'desc' },
  { sort: 'updatedAt', order: 'desc' }, { sort: 'updatedAt', order: 'asc' },
  { sort: 'createdAt', order: 'desc' }, { sort: 'createdAt', order: 'asc' },
  { sort: 'title', order: 'asc' }, { sort: 'title', order: 'desc' },
];

export const isListSort = ({ sort, order }: { sort: string; order: string }, q: string): boolean =>
  LIST_SORTS.some((known) => known.sort === sort && known.order === order) && (sort !== 'relevance' || q.trim() !== '');

/** The order in use: a search shows its best matches first unless the reader chose another order. */
export const sortOf = ({ q, sort }: Pick<ListQuery, 'q' | 'sort'>): ListSort => sort ?? (q.trim() ? LIST_SORTS[0] : LIST_SORTS[1]);

/** The query string of a list, without the `?`. */
export function listParams(query: ListQuery): URLSearchParams {
  const { q, sort } = query;
  const params = new URLSearchParams();
  if (q.trim()) params.set('q', q.trim());
  for (const name of activeFilters(query)) params.set(name, String(query[name]));
  if (sort) {
    params.set('sort', sort.sort);
    params.set('order', sort.order);
  }
  return params;
}

/** The list an address names. What it does not know is left out. */
export function listFromParams(params: URLSearchParams): ListQuery {
  const q = params.get('q') ?? '';
  const sort = LIST_SORTS.find((known) => known.sort === params.get('sort') && known.order === params.get('order'));
  const tag = params.get('tag');
  const flag = (name: Flag) => { const value = params.get(name); return value === 'true' || value === 'false' ? value === 'true' : null; };
  return {
    q, sort: sort && isListSort(sort, q) ? sort : null,
    tag: tag && isUuidV4(tag) ? tag : null,
    level: SECURITY_LEVELS.find((level) => String(level) === params.get('level')) ?? null,
    pinned: flag('pinned'), protected: flag('protected'), verified: flag('verified'),
  };
}
