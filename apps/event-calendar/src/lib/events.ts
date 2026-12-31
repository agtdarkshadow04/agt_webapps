/** The calendar's events, as the API answers them. */

export type EventStatus = 'published' | 'unpublished' | 'pending' | 'rejected';

/** What the month view and its search need of an event. */
export interface EventSummary {
  id: string;
  /** The four hexadecimal digits that old links have instead of the ID. */
  legacyId: string | null;
  name: string;
  type: string;
  /** Who hosts it. */
  civilization: string | null;
  /** UTC, as is `end`. */
  start: string;
  end: string | null;
  galaxy: string;
  region: string;
  system: string;
  planet: string | null;
  /** Usually the 12 hexadecimal digits of a portal address, but older events say other things here. */
  portalCode: string;
}

export interface CalendarEvent extends EventSummary {
  /** Markdown. */
  description: string;
  links: string[];
  coverUrl: string | null;
}

/** What a form sends. */
export interface EventContent extends Omit<EventSummary, 'id' | 'legacyId'> {
  description: string;
  links: string[];
  coverImageId: string | null;
}

/** `withdraw` is for the member who submitted it, `delete` for the Admin. */
export type EventAction = 'edit' | 'withdraw' | 'publish' | 'reject' | 'unpublish' | 'delete';

/** An event of a member's own list, or of the Moderators'. */
export interface ManagedEventSummary extends EventSummary {
  status: EventStatus;
  coverUrl: string | null;
  /** Null for an event of a visitor, the Admin or a member who is gone, and for whoever may not know it. */
  submittedBy: string | null;
  submittedAt: string;
}

/** An event as the member may work on it. */
export interface ManagedEvent extends CalendarEvent, Omit<ManagedEventSummary, keyof EventSummary> {
  coverImageId: string | null;
  version: number;
  /** What the member may do with it. */
  actions: EventAction[];
}

/** What only the Admin learns: the AGT username that a visitor gave with the event. */
export interface AdminEventSummary extends ManagedEventSummary { agtUsername: string | null }
export interface AdminEvent extends ManagedEvent { agtUsername: string | null }

export interface Holiday {
  id: string;
  name: string;
  civilization: string;
  /** The first one, `YYYY-MM-DD`; it returns every year. */
  date: string;
  type: string;
}

/** What the dashboard adds to a holiday or an entry of the change log. */
interface Editable { published: boolean; version: number }
export interface AdminHoliday extends Holiday, Editable {}
/** An entry as the Admin wrote it: a comma or a new line starts the next change. */
export interface AdminChange extends Editable { id: string; date: string; changes: string }

export interface CalendarChange {
  id: string;
  /** `YYYY-MM-DD`. */
  date: string;
  changes: string[];
}

/** An ID from before 1.0, in any case. */
export const isLegacyEventId = (value: string): boolean => /^[0-9a-f]{4}$/i.test(value);
