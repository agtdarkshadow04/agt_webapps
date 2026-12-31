/** The calls for submitting events and reviewing them. */
import { apiRequest } from '@agt/core/lib/client';
import { uploadAdminImage, uploadImage } from '@agt/core/lib/imageApi';
import type { Upload } from '@agt/core/lib/imageApi';
import type { AdminEvent, EventAction, EventContent, ManagedEvent, ManagedEventSummary } from './events';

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

export type EventStep = Exclude<EventAction, 'edit'>;
type OneEvent<Event> = { event: Event };

/** The calls for one event, the same for a member and for the Admin. */
function eventCalls<Event extends ManagedEvent>(path: string, upload: (file: File) => Promise<Upload>) {
  const addressOf = (id: string) => `${path}/${encodeURIComponent(id)}`;
  return {
    /** Stores a cover before the event that shows it. */
    upload,
    get: (id: string, signal?: AbortSignal) => apiRequest<Event>(addressOf(id), { signal }),
    create: async (event: EventContent) => (await apiRequest<OneEvent<Event>>(path, { method: 'POST', json: event })).event,
    replace: async ({ id, version }: ManagedEvent, event: EventContent) =>
      (await apiRequest<OneEvent<Event>>(addressOf(id), { method: 'PUT', json: { ...event, version } })).event,
    /** Takes the event a step further. Null once it is gone. */
    async take({ id, version }: ManagedEvent, step: EventStep): Promise<Event | null> {
      if (step === 'withdraw' || step === 'delete') {
        await apiRequest(`${addressOf(id)}?version=${version}`, { method: 'DELETE' });
        return null;
      }
      return (await apiRequest<OneEvent<Event>>(`${addressOf(id)}/${step}`, { method: 'POST', json: { version } })).event;
    },
  };
}

export const MEMBER_EVENTS = eventCalls('/api/member/events', uploadImage);
export const ADMIN_EVENTS = eventCalls<AdminEvent>('/api/admin/events', uploadAdminImage);
