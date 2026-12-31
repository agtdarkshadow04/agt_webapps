import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { formatTimestamp, isIsoDate, localInputToUtcIso, utcIsoToLocalInput } from '../lib/datetime';

describe('datetime-local conversions', () => {
  it('converts from the chosen offset to UTC and back', () => {
    assert.equal(localInputToUtcIso('2026-09-01T20:30', 120), '2026-09-01T18:30:00Z');
    assert.equal(localInputToUtcIso('2026-01-01T01:00', -300), '2026-01-01T06:00:00Z');
    assert.equal(localInputToUtcIso('2026-01-01T00:15', 345), '2025-12-31T18:30:00Z');
    assert.equal(utcIsoToLocalInput('2026-09-01T18:30:00Z', 120), '2026-09-01T20:30');
    assert.equal(utcIsoToLocalInput(null, 0), '');
  });

  it('rejects malformed and impossible values', () => {
    assert.equal(localInputToUtcIso('', 0), null);
    assert.equal(localInputToUtcIso('2026-02-30T10:00', 0), null);
    assert.equal(localInputToUtcIso('2026-09-01 20:30', 0), null);
  });
});

describe('timestamps (I18N-5)', () => {
  it('writes a timestamp at the reader\'s offset in their language', () => {
    assert.equal(formatTimestamp('2026-07-12T23:30:00.000Z', 'en-GB', 60), '13 Jul 2026, 00:30');
    assert.equal(formatTimestamp('not a time', 'en', 0), 'not a time');
  });
});

describe('dates', () => {
  it('are real ones, written YYYY-MM-DD', () => {
    assert.equal(isIsoDate('2024-02-29'), true);
    for (const value of ['2023-02-29', '2026-02-30', '2026-13-01', '01-Jun-2026', '2026-6-1', '2026-06-01T00:00:00Z', '']) assert.equal(isIsoDate(value), false, value);
  });
});
