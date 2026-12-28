/** The list of articles: how it is searched and sorted. The address of the front page and the API use the same names. */
import type { ArticleListItem } from './articles';

export const ARTICLE_SORTS = ['updatedAt', 'createdAt', 'title', 'relevance'] as const;
export type ArticleSort = (typeof ARTICLE_SORTS)[number];
export const SORT_ORDERS = ['asc', 'desc'] as const;
export interface ListSort { sort: ArticleSort; order: (typeof SORT_ORDERS)[number] }

/** `sort` is null for the usual order. */
export interface ListQuery { q: string; sort: ListSort | null }

export interface ArticlePage { items: ArticleListItem[]; nextCursor: string | null; total: number }

export const EVERY_ARTICLE: ListQuery = { q: '', sort: null };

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
export const sortOf = ({ q, sort }: ListQuery): ListSort => sort ?? (q.trim() ? LIST_SORTS[0] : LIST_SORTS[1]);

/** The query string of a list, without the `?`. */
export function listParams({ q, sort }: ListQuery): URLSearchParams {
  const params = new URLSearchParams();
  if (q.trim()) params.set('q', q.trim());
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
  return { q, sort: sort && isListSort(sort, q) ? sort : null };
}
