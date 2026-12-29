/**
 * The pages and their addresses: `/` (with the list's search, filters and order), `?article=<id>`, `?page=write` (with
 * `&id=<id>` to edit), `?page=history&id=<id>`, `?page=login`, `?page=images` and `?page=feedback`.
 */
import { listFromParams, listParams } from './articleList';
import type { ListQuery } from './articleList';

export type View =
  | { kind: 'home'; list: ListQuery }
  | { kind: 'article'; id: string }
  | { kind: 'write'; id: string | null }
  | { kind: 'history'; id: string }
  | { kind: 'login' }
  | { kind: 'images' }
  | { kind: 'feedback' };

export const articleHref = (id: string): string => `?article=${encodeURIComponent(id)}`;

export function viewHref(view: View): string {
  switch (view.kind) {
    case 'home': {
      const params = listParams(view.list);
      return params.size > 0 ? `/?${params}` : '/';
    }
    case 'article': return articleHref(view.id);
    case 'write': return view.id ? `?page=write&id=${encodeURIComponent(view.id)}` : '?page=write';
    case 'history': return `?page=history&id=${encodeURIComponent(view.id)}`;
    default: return `?page=${view.kind}`;
  }
}

/** The page of an address; an unknown one is the list. */
export function viewFromSearch(search: string): View {
  const params = new URLSearchParams(search);
  const article = params.get('article');
  if (article) return { kind: 'article', id: article };
  const page = params.get('page');
  const id = params.get('id') || null;
  if (page === 'write') return { kind: 'write', id };
  if (page === 'history' && id) return { kind: 'history', id };
  return page === 'login' || page === 'images' || page === 'feedback' ? { kind: page } : { kind: 'home', list: listFromParams(params) };
}
