/** Who may do what with an event. The server enforces it; the pages only offer what is allowed. */
import type { MemberRole } from '@agt/core/lib/members';
import { roleAtLeast } from './api';
import type { EventAction, EventStatus } from './events';

export interface EventViewer { id: string; role: MemberRole }
interface Event { status: EventStatus; submittedById: string | null }

const isModerator = ({ role }: EventViewer): boolean => roleAtLeast(role, 'Moderator');
const isOwn = (viewer: EventViewer, event: Event): boolean => event.submittedById === viewer.id;

/** Everyone sees what is published. Of the rest, a member sees their own events, and a Moderator all. */
export const canSeeEvent = (viewer: EventViewer, event: Event): boolean => event.status === 'published' || isInvolved(viewer, event);
/** Whether the event is the member's own or theirs to review: only then do they learn who submitted it. */
export const isInvolved = (viewer: EventViewer, event: Event): boolean => isOwn(viewer, event) || isModerator(viewer);

/** What a Moderator can make of an event, by its status. */
const DECISIONS: Record<EventStatus, readonly EventAction[]> = {
  pending: ['publish', 'reject'], published: ['unpublish'], unpublished: [], rejected: [],
};

/** The Admin works on every event, whatever its status, and can put one back on the calendar. */
export function adminEventActions({ status }: Pick<Event, 'status'>): EventAction[] {
  return ['edit', ...(status === 'published' ? ['unpublish'] as const : ['publish'] as const), ...(status === 'pending' ? ['reject'] as const : []), 'delete'];
}

export function eventActions(viewer: EventViewer, event: Event): EventAction[] {
  if (!isInvolved(viewer, event)) return [];
  const pending = event.status === 'pending';
  return [
    ...(pending ? ['edit'] as const : []),
    ...(isModerator(viewer) ? DECISIONS[event.status] : []),
    ...(pending && isOwn(viewer, event) ? ['withdraw'] as const : []),
  ];
}
