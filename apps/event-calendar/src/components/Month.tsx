import { useEffect, useMemo, useState } from 'react';
import { formatTranslation } from '@agt/core/lib/translations';
import { ChevronLeftIcon, ChevronRightIcon } from '@agt/core/ui/Icons';
import { NavLink } from '@agt/core/ui/NavLink';
import { QuietButton } from '@agt/core/ui/QuietButton';
import { dayOf, dayPosition, firstDay, formatAt, isMonth, isOnDay, isoDay, monthOf, monthWeeks, moveMonth } from '../lib/calendar';
import type { DayPosition } from '../lib/calendar';
import type { EventSummary } from '../lib/events';
import { eventHref } from '../lib/pages';
import type { Translations } from '../translations';

interface MonthProps {
  t: Translations;
  locale: string;
  /** The reader's time zone, in words and as its offset. */
  timeZone: { label: string; offsetMinutes: number };
  /** `YYYY-MM`. */
  month: string;
  /** Null returns to the current month, whichever that is by then. */
  onMonth: (month: string | null) => void;
  /** Those that the search and the filters let through, in any month; null while they load. */
  events: EventSummary[] | null;
  onOpen: (id: string) => void;
}

const POSITION: Record<Exclude<DayPosition, 'single'>, 'starts' | 'continues' | 'ends'> = { start: 'starts', middle: 'continues', end: 'ends' };

/**
 * A month, with every event on each day it touches. Where a table has no room, on a phone or with large text, the same
 * days are a list: only those of the month that have an event (styles.css).
 */
export function Month({ t, locale, timeZone, month, onMonth, events, onOpen }: MonthProps) {
  const { label, offsetMinutes } = timeZone;
  const weeks = useMemo(() => monthWeeks(month), [month]);
  const today = dayOf(Date.now(), offsetMinutes);
  const format = (time: number, options: Intl.DateTimeFormatOptions) => formatAt(time, locale, 0, options);
  const shown = events?.filter((event) => weeks.some((week) => week.some((day) => isOnDay(event, day, offsetMinutes)))) ?? [];

  let count = '';
  if (events) {
    count = shown.length === 0 ? t.noMatchingEvents
      : formatTranslation(shown.length === 1 ? t.matchingEventSummary : t.matchingEventsSummary, { count: new Intl.NumberFormat(locale).format(shown.length) });
  }

  return (
    <section className="month" aria-labelledby="month-name">
      <header className="month-head">
        <div>
          <h2 id="month-name" aria-live="polite">{format(firstDay(month), { month: 'long', year: 'numeric' })}</h2>
          <p>{formatTranslation(t.viewerLocalTime, { timeZone: label })}</p>
        </div>
        <div className="month-moves" role="group" aria-label={t.calendarNavigation}>
          <QuietButton icon={<ChevronLeftIcon />} label={t.previousMonth} onClick={() => onMonth(moveMonth(month, -1))} />
          <button className="button button-secondary" type="button" onClick={() => onMonth(null)}>{t.today}</button>
          <QuietButton icon={<ChevronRightIcon />} label={t.nextMonth} onClick={() => onMonth(moveMonth(month, 1))} />
          <MonthField label={t.goToMonth} month={month} onMonth={onMonth} />
        </div>
      </header>
      <p className="month-count" role="status">{count}</p>
      <div className="month-frame">
        <table className="month-days" aria-labelledby="month-name">
          <thead>
            <tr>
              {weeks[0].map((day) => (
                <th key={day} scope="col" abbr={format(day, { weekday: 'long' })}>
                  <span className="month-weekday">{format(day, { weekday: 'long' })}</span>
                  <span className="month-weekday-short" aria-hidden="true">{format(day, { weekday: 'short' })}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {weeks.map((week) => (
              <tr key={week[0]}>
                {week.map((day) => {
                  const here = shown.filter((event) => isOnDay(event, day, offsetMinutes));
                  const states = [monthOf(day) !== month && 'is-outside', day === today && 'is-today', here.length === 0 && 'is-empty'];
                  return (
                    <td key={day} className={states.filter(Boolean).join(' ') || undefined}>
                      <p className="month-day">
                        <span className="sr-only">{format(day, { dateStyle: 'full' })}</span>
                        <time dateTime={isoDay(day)} aria-hidden="true">{new Date(day).getUTCDate()}</time>
                        <span className="month-day-name" aria-hidden="true">{format(day, { weekday: 'long' })}</span>
                        {day === today && <span className="month-today">{t.today}</span>}
                      </p>
                      {here.length > 0 && (
                        <ul>
                          {here.map((event) => {
                            const position = dayPosition(event, day, offsetMinutes);
                            return (
                              <li key={event.id}>
                                <NavLink className={`month-event is-${position}`} href={eventHref(event.id)} onNavigate={() => onOpen(event.id)}>
                                  <span className="month-event-time">
                                    {position === 'single' ? formatAt(Date.parse(event.start), locale, offsetMinutes, { timeStyle: 'short' }) : t[POSITION[position]]}
                                  </span>
                                  {' '}
                                  <span className="month-event-name">{event.name}</span>
                                </NavLink>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** Goes to any month. A browser without a picker for months has a text field here, which takes effect once it says one. */
function MonthField({ label, month, onMonth }: { label: string; month: string; onMonth: (month: string) => void }) {
  const [typed, setTyped] = useState(month);
  useEffect(() => setTyped(month), [month]);
  return (
    <div className="field month-field">
      <input type="month" aria-label={label} value={typed} onBlur={() => setTyped(month)}
        onChange={({ target: { value } }) => {
          setTyped(value);
          if (isMonth(value)) onMonth(value);
        }} />
    </div>
  );
}
