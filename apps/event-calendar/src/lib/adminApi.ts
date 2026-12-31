/** The calls of the dashboard's own tabs. Those for one event are `ADMIN_EVENTS`. */
import { apiRequest } from '@agt/core/lib/client';
import type { AdminChange, AdminEventSummary, AdminHoliday, EventStatus } from './events';
import type { ChangeContent, HolidayContent } from './listInput';

export interface AdminEventPage { items: AdminEventSummary[]; nextCursor: string | null; counts: Record<EventStatus, number> }
export interface AdminEventFilter { status: EventStatus | null; search: string }

export function listAdminEvents({ status, search }: AdminEventFilter, cursor: string | null, signal?: AbortSignal) {
  const query = new URLSearchParams({ ...(status && { status }), ...(search && { q: search }), ...(cursor && { cursor }) });
  return apiRequest<AdminEventPage>(`/api/admin/events?${query}`, { signal });
}

function listCalls<Item extends { id: string; version: number }, Content extends object>(path: string) {
  return {
    all: (signal?: AbortSignal) => apiRequest<{ items: Item[] }>(path, { signal }).then(({ items }) => items),
    create: (content: Content) => apiRequest(path, { method: 'POST', json: content }),
    replace: ({ id, version }: Item, content: Content) => apiRequest(`${path}/${id}`, { method: 'PUT', json: { ...content, version } }),
    remove: ({ id, version }: Item) => apiRequest(`${path}/${id}?version=${version}`, { method: 'DELETE' }),
  };
}

export const HOLIDAYS = listCalls<AdminHoliday, HolidayContent>('/api/admin/holidays');
export const CHANGES = listCalls<AdminChange, ChangeContent>('/api/admin/changelog');
