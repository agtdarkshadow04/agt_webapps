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

export interface Holiday {
  id: string;
  name: string;
  civilization: string;
  /** The first one, `YYYY-MM-DD`; it returns every year. */
  date: string;
  type: string;
}

export interface CalendarChange {
  id: string;
  /** `YYYY-MM-DD`. */
  date: string;
  changes: string[];
}

/** An ID from before 1.0, in any case. */
export const isLegacyEventId = (value: string): boolean => /^[0-9a-f]{4}$/i.test(value);
