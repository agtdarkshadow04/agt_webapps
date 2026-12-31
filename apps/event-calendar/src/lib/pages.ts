/**
 * The pages and their addresses: `/` with a month and the calendar's search and filters (`?month=2026-09&type=Race`),
 * `?event=<id>`, `?page=login` and `?page=images`. Links from before version 4 name an event with `event_id`.
 */
import { isMonth } from './calendar';
import { EVERY_EVENT, filterParams, filtersFromParams } from './eventSearch';
import type { EventFilters } from './eventSearch';

export type View =
  /** Without a month, the current one. */
  | { kind: 'home'; month: string | null; filters: EventFilters }
  | { kind: 'event'; id: string }
  | { kind: 'login' }
  | { kind: 'images' };

export const HOME: View = { kind: 'home', month: null, filters: EVERY_EVENT };

export const eventHref = (id: string): string => `?event=${encodeURIComponent(id)}`;

export function viewHref(view: View): string {
  switch (view.kind) {
    case 'home': {
      const params = new URLSearchParams([...(view.month ? [['month', view.month]] : []), ...filterParams(view.filters)]);
      return params.size > 0 ? `/?${params}` : '/';
    }
    case 'event': return eventHref(view.id);
    default: return `?page=${view.kind}`;
  }
}

/** The page of an address; an unknown one is the calendar. */
export function viewFromSearch(search: string): View {
  const params = new URLSearchParams(search);
  const event = params.get('event') || params.get('event_id');
  if (event) return { kind: 'event', id: event };
  const page = params.get('page');
  if (page === 'login' || page === 'images') return { kind: page };
  const month = params.get('month') ?? '';
  return { kind: 'home', month: isMonth(month) ? month : null, filters: filtersFromParams(params) };
}
