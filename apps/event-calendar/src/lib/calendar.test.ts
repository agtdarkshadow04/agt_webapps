import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DAY, dayOf, dayPosition, eventDays, firstDay, formatAt, isMonth, isOnDay, isoDay, monthWeeks, moveMonth } from './calendar';
import type { EventDates } from './calendar';

const day = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const event = (start: string, end: string | null = null): EventDates => ({ start, end });

describe('the days of an event', () => {
  it('are all the ones it spans', () => {
    const rally = event('2026-09-10T10:00:00Z', '2026-09-12T18:00:00Z');
    const positions = ['2026-09-09', '2026-09-10', '2026-09-11', '2026-09-12', '2026-09-13']
      .map((iso) => (isOnDay(rally, day(iso), 0) ? dayPosition(rally, day(iso), 0) : null));
    assert.deepEqual(positions, [null, 'start', 'middle', 'end', null]);
    assert.equal(dayPosition(event('2026-09-10T10:00:00Z'), day('2026-09-10'), 0), 'single');
  });

  it('are those of the chosen UTC offset, and an end at its midnight is not one', () => {
    const evening = event('2026-09-10T01:30:00Z');
    assert.equal(isOnDay(evening, day('2026-09-09'), -300), true);
    assert.equal(isOnDay(evening, day('2026-09-10'), -300), false);
    // 18:30 UTC is midnight at UTC+5:30.
    const untilMidnight = event('2026-09-10T12:00:00Z', '2026-09-11T18:30:00Z');
    assert.equal(eventDays(untilMidnight, 330).last, day('2026-09-11'));
    assert.equal(eventDays(event('2026-09-10T00:00:00Z', '2026-09-10T00:00:00Z'), 0).last, day('2026-09-10'));
    assert.equal(formatAt(Date.parse(evening.start), 'en', -300, { hour: 'numeric', minute: '2-digit', hour12: false }), '20:30');
  });

  it('work before 1970 too', () => {
    assert.equal(isoDay(dayOf(Date.parse('1969-12-31T23:00:00Z'), 0)), '1969-12-31');
  });
});

describe('a month', () => {
  it('has whole weeks from Sunday to Saturday', () => {
    const days = monthWeeks('2026-08').flat();
    assert.equal(new Date(days[0]).getUTCDay(), 0);
    assert.equal(new Date(days.at(-1)!).getUTCDay(), 6);
    assert.deepEqual([isoDay(days[0]), isoDay(days.at(-1)!)], ['2026-07-26', '2026-09-05']);
    assert.ok(days.every((one, index) => index === 0 || one - days[index - 1] === DAY));
    // February 2026 fills its four weeks exactly.
    assert.equal(monthWeeks('2026-02').length, 4);
  });

  it('is followed and preceded by another, across years', () => {
    assert.deepEqual([moveMonth('2026-12', 1), moveMonth('2026-01', -1)], ['2027-01', '2025-12']);
    assert.equal(isoDay(firstDay('2026-12')), '2026-12-01');
    assert.deepEqual(['2026-09', '2026-13', '2026-9', '', '26-09'].map(isMonth), [true, false, false, false, false]);
  });
});
