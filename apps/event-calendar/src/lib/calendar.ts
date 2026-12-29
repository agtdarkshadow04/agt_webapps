/**
 * The calendar's days and months, at the UTC offset the reader has chosen. A day is the number of its midnight, as if that
 * were UTC, so no time zone of the browser and no change to summer time ever moves one; a month is `YYYY-MM`.
 */
import type { EventSummary } from './events';

const MINUTE = 60_000;
export const DAY = 86_400_000;

/** When an event happens. */
export type EventDates = Pick<EventSummary, 'start' | 'end'>;

export const dayOf = (time: number, offsetMinutes: number): number => Math.floor((time + offsetMinutes * MINUTE) / DAY) * DAY;

/** The first and the last day of an event. One that ends at midnight does not touch the day that begins then. */
export function eventDays({ start, end }: EventDates, offsetMinutes: number): { first: number; last: number } {
  const from = Date.parse(start);
  const to = end === null ? from : Date.parse(end);
  return { first: dayOf(from, offsetMinutes), last: dayOf(to > from ? to - 1 : to, offsetMinutes) };
}

export function isOnDay(event: EventDates, day: number, offsetMinutes: number): boolean {
  const { first, last } = eventDays(event, offsetMinutes);
  return first <= day && day <= last;
}

export type DayPosition = 'single' | 'start' | 'middle' | 'end';

/** Which part of an event a day has, of those it is on. */
export function dayPosition(event: EventDates, day: number, offsetMinutes: number): DayPosition {
  const { first, last } = eventDays(event, offsetMinutes);
  if (first === last) return 'single';
  if (day === first) return 'start';
  return day === last ? 'end' : 'middle';
}

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
export const isMonth = (value: string): boolean => MONTH.test(value);
export const monthOf = (day: number): string => new Date(day).toISOString().slice(0, 7);
/** The first day of a month. */
export const firstDay = (month: string): number => Date.parse(`${month}-01T00:00:00Z`);

export function moveMonth(month: string, by: number): string {
  const date = new Date(firstDay(month));
  date.setUTCMonth(date.getUTCMonth() + by);
  return monthOf(date.getTime());
}

/** The weeks a month's page shows, each from Sunday to Saturday. */
export function monthWeeks(month: string): number[][] {
  const first = firstDay(month);
  const last = firstDay(moveMonth(month, 1)) - DAY;
  const weeks: number[][] = [];
  for (let sunday = first - new Date(first).getUTCDay() * DAY; sunday <= last; sunday += 7 * DAY) {
    weeks.push(Array.from({ length: 7 }, (_, index) => sunday + index * DAY));
  }
  return weeks;
}

/** `YYYY-MM-DD`, for `<time>`. */
export const isoDay = (day: number): string => new Date(day).toISOString().slice(0, 10);

/** A day or a time in the reader's language. For a day, the offset is 0. */
export const formatAt = (time: number, locale: string, offsetMinutes: number, options: Intl.DateTimeFormatOptions): string =>
  new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(time + offsetMinutes * MINUTE);
