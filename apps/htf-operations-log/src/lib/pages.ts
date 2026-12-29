/**
 * The pages and their addresses: `/` with the archive's search and filters (`?traveller=<name>` alone is a traveller's
 * page), `?log=<id>`, `?page=timeline`, `?page=stats` (a dialog over the archive), `?page=login` and `?page=images`.
 */
import { EVERY_LOG, filterParams, filtersFromParams } from './logSearch';
import type { LogFilters, NamePage } from './logSearch';

const PAGES = ['timeline', 'stats', 'login', 'images'] as const;

export type View =
  | { kind: 'home'; filters: LogFilters }
  | { kind: 'log'; id: string }
  | { kind: (typeof PAGES)[number] };

export const HOME: View = { kind: 'home', filters: EVERY_LOG };

export const logHref = (id: string): string => `?log=${encodeURIComponent(id)}`;

export const nameView = ({ kind, name }: NamePage): View => ({ kind: 'home', filters: { ...EVERY_LOG, [kind]: name } });

export function viewHref(view: View): string {
  switch (view.kind) {
    case 'home': {
      const params = filterParams(view.filters);
      return params.size > 0 ? `/?${params}` : '/';
    }
    case 'log': return logHref(view.id);
    default: return `?page=${view.kind}`;
  }
}

/** The page of an address; an unknown one is the archive. */
export function viewFromSearch(search: string): View {
  const params = new URLSearchParams(search);
  const log = params.get('log');
  if (log) return { kind: 'log', id: log };
  const page = PAGES.find((name) => name === params.get('page'));
  return page ? { kind: page } : { kind: 'home', filters: filtersFromParams(params) };
}
