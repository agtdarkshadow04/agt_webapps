import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { EVERY_EVENT, filterEvents, valuesOf } from './eventSearch';
import type { EventFilters } from './eventSearch';
import type { EventSummary } from './events';

const event = (overrides: Partial<EventSummary>): EventSummary => ({
  id: 'a1b2a1b2-0000-4000-8000-000000000001', legacyId: null, name: 'Hyades Trade Meet', type: 'Trade', civilization: 'Hyades Travellers Foundation',
  start: '2026-09-05T12:00:00Z', end: null, galaxy: 'Hyades', region: 'Core', system: 'Atlas Station', planet: null, portalCode: '0123ABCD4567', ...overrides,
});
const events = [
  event({}),
  event({ id: 'e5f6a7b8-0000-4000-8000-000000000002', legacyId: 'C3D4', name: 'Euclid Rally', type: 'Race', civilization: null, start: '2026-10-15T18:00:00Z', galaxy: 'Euclid', system: 'New Athena', planet: 'Nexus Point', portalCode: '89ABCDEF0123' }),
];
const names = (filters: Partial<EventFilters>, now = '2026-09-01T00:00:00Z', offset = 0) =>
  filterEvents(events, { ...EVERY_EVENT, ...filters }, Date.parse(now), offset).map(({ name }) => name);

describe('the calendar\'s search and filters', () => {
  it('find an event by its name, IDs, host, places and portal code', () => {
    for (const q of ['rally', 'c3d4', 'E5F6A7B8', 'race', 'euclid', 'athena', 'nexus', '89abcdef0123', '  Rally ']) assert.deepEqual(names({ q }), ['Euclid Rally'], q);
    assert.deepEqual(names({ q: 'foundation' }), ['Hyades Trade Meet']);
    assert.deepEqual(names({ q: 'nowhere' }), []);
    assert.deepEqual(names({ q: '2026-10' }), [], 'a date is not a text');
  });

  it('are combined', () => {
    assert.deepEqual(names({ type: 'Trade', galaxy: 'Hyades' }), ['Hyades Trade Meet']);
    assert.deepEqual(names({ type: 'Trade', galaxy: 'Euclid' }), []);
    assert.deepEqual(names({ civilization: 'Hyades Travellers Foundation', q: 'meet' }), ['Hyades Trade Meet']);
  });

  it('take today at the reader\'s offset, and the 30 days after it', () => {
    assert.deepEqual(names({ when: 'upcoming' }, '2026-09-05T23:00:00Z'), ['Hyades Trade Meet', 'Euclid Rally'], 'today is not over yet');
    assert.deepEqual(names({ when: 'upcoming' }, '2026-09-05T23:00:00Z', 120), ['Euclid Rally']);
    assert.deepEqual(names({ when: 'next30' }, '2026-09-15T00:00:00Z'), ['Euclid Rally'], 'day 30');
    assert.deepEqual(names({ when: 'next30' }, '2026-09-14T00:00:00Z'), []);
  });

  it('offer what the events have, once and in order', () => {
    assert.deepEqual(valuesOf([...events, events[0]], 'type'), ['Race', 'Trade']);
    assert.deepEqual(valuesOf(events, 'civilization'), ['Hyades Travellers Foundation']);
  });
});
