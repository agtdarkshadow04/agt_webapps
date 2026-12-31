/** The calls of the calendar's pages. */
import { apiRequest } from '@agt/core/lib/client';
import type { CalendarChange, CalendarEvent, EventSummary, Holiday } from './events';

export const listEvents = (signal?: AbortSignal) => apiRequest<{ items: EventSummary[] }>('/api/events', { signal }).then(({ items }) => items);

export const listHolidays = (signal?: AbortSignal) => apiRequest<{ items: Holiday[] }>('/api/holidays', { signal }).then(({ items }) => items);
export const listChanges = (signal?: AbortSignal) => apiRequest<{ items: CalendarChange[] }>('/api/changelog', { signal }).then(({ items }) => items);

export const getEvent = (id: string, signal?: AbortSignal) => apiRequest<CalendarEvent>(`/api/events/${encodeURIComponent(id)}`, { signal });

/** The address that opens a portal address in the glyph tool. */
export function glyphToolUrl(base: string, { galaxy, portalCode }: Pick<CalendarEvent, 'galaxy' | 'portalCode'>): string {
  const url = new URL(base);
  url.searchParams.set('embed', 'false');
  url.searchParams.set('galaxy', galaxy);
  url.searchParams.set('glyphs', portalCode);
  return url.href;
}
