/** The search and the filters of the calendar, as the address names them. The browser has every event, so it filters them itself. */
import { SEARCH_LIMITS } from '@agt/core/lib/search';
import { DAY, dayOf, eventDays } from './calendar';
import type { EventSummary } from './events';

export const WHEN = ['upcoming', 'next30'] as const;

export interface EventFilters {
  q: string;
  type: string;
  civilization: string;
  galaxy: string;
  /** One of `WHEN`, or empty for all dates. */
  when: string;
}

export const EVERY_EVENT: EventFilters = { q: '', type: '', civilization: '', galaxy: '', when: '' };
/** Those in the dialog, in its order. */
export const FILTER_KEYS = ['type', 'civilization', 'galaxy', 'when'] as const;

/** Those in use, for the address. */
export const filterParams = (filters: EventFilters): [string, string][] => Object.entries(filters).filter(([, value]) => value !== '');

/** An unknown time and too long a value count as none. */
export function filtersFromParams(params: URLSearchParams): EventFilters {
  const read = (key: keyof EventFilters) => (params.get(key) ?? '').trim();
  const when = read('when');
  return {
    q: read('q').slice(0, SEARCH_LIMITS.q), type: read('type'), civilization: read('civilization'), galaxy: read('galaxy'),
    when: WHEN.some((known) => known === when) ? when : '',
  };
}

export function filterEvents(events: EventSummary[], filters: EventFilters, now: number, offsetMinutes: number): EventSummary[] {
  const words = filters.q.trim().toLocaleLowerCase();
  const today = dayOf(now, offsetMinutes);
  return events.filter((event) => {
    if (filters.type && event.type !== filters.type) return false;
    if (filters.civilization && event.civilization !== filters.civilization) return false;
    if (filters.galaxy && event.galaxy !== filters.galaxy) return false;
    const { first, last } = eventDays(event, offsetMinutes);
    if (filters.when && last < today) return false;
    if (filters.when === 'next30' && first > today + 30 * DAY) return false;
    const { start: _start, end: _end, ...texts } = event;
    return words === '' || Object.values(texts).some((text) => text?.toLocaleLowerCase().includes(words));
  });
}

/** The values that a filter offers: every one that an event has. */
export const valuesOf = (events: EventSummary[], key: 'type' | 'civilization' | 'galaxy'): string[] =>
  [...new Set(events.map((event) => event[key]).filter((value) => value !== null && value !== ''))].sort((a, b) => a!.localeCompare(b!)) as string[];
