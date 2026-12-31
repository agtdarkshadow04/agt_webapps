/** The calls for submitting events and reviewing them. */
import { apiRequest } from '@agt/core/lib/client';
import type { EventAction, EventContent, ManagedEvent, ManagedEventSummary } from './events';

export const CAPTCHA_URL = '/api/submissions/captcha';

/** Sends a visitor's event, with its cover if there is one and the solved captcha. */
export function submitAsVisitor({ coverImageId: _none, ...event }: EventContent, { agtUsername, captcha, cover }: { agtUsername: string; captcha: string; cover: File | null }): Promise<unknown> {
  const body = new FormData();
  body.set('event', JSON.stringify(event));
  body.set('agtUsername', agtUsername);
  body.set('altcha', captcha);
  if (cover) body.set('cover', cover);
  return apiRequest('/api/submissions', { method: 'POST', body });
}

interface EventPage { items: ManagedEventSummary[]; nextCursor: string | null }
/** The member's own events, or those that wait for review. */
export type EventListKind = 'submissions' | 'moderation';

export const listManagedEvents = (kind: EventListKind, cursor: string | null, signal?: AbortSignal) =>
  apiRequest<EventPage>(`/api/member/events${kind === 'moderation' ? '/pending' : ''}${cursor ? `?${new URLSearchParams({ cursor })}` : ''}`, { signal });

export const countPendingEvents = (signal?: AbortSignal) => apiRequest<{ pending: number }>('/api/member/events/counts', { signal }).then(({ pending }) => pending);

const addressOf = (id: string) => `/api/member/events/${encodeURIComponent(id)}`;
const eventOf = ({ event }: { event: ManagedEvent }) => event;

export const getManagedEvent = (id: string, signal?: AbortSignal) => apiRequest<ManagedEvent>(addressOf(id), { signal });
export const submitAsMember = (event: EventContent) => apiRequest<{ event: ManagedEvent }>('/api/member/events', { method: 'POST', json: event }).then(eventOf);
export const replaceEvent = ({ id, version }: ManagedEvent, event: EventContent) =>
  apiRequest<{ event: ManagedEvent }>(addressOf(id), { method: 'PUT', json: { ...event, version } }).then(eventOf);

export type EventStep = Exclude<EventAction, 'edit'>;
/** Takes the event a step further. Null once it is withdrawn: it is gone. */
export async function takeStep({ id, version }: ManagedEvent, step: EventStep): Promise<ManagedEvent | null> {
  if (step === 'withdraw') {
    await apiRequest(`${addressOf(id)}?version=${version}`, { method: 'DELETE' });
    return null;
  }
  return eventOf(await apiRequest<{ event: ManagedEvent }>(`${addressOf(id)}/${step}`, { method: 'POST', json: { version } }));
}
