import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  browserTimeZone,
  createSettingsStore,
  parseUtcOffset,
  resolveTimeZone,
  TIME_ZONES,
} from '../lib/displaySettings';

const store = createSettingsStore('test_settings', (saved) => (saved.wide === true ? { wide: true } : {}));

describe('display settings', () => {
  it('uses Auto and the requested defaults', () => {
    assert.deepEqual(store.defaults(), {
      fontScale: '1x',
      locale: 'en',
      timeZone: 'Auto',
    });
  });

  it('resolves Auto to the browser offset', () => {
    const now = new Date('2026-08-28T17:00:00Z');
    now.getTimezoneOffset = () => 300;

    assert.equal(browserTimeZone(now), 'UTC-05:00');
    assert.deepEqual(resolveTimeZone('Auto', now), {
      label: 'UTC-05:00',
      offsetMinutes: -300,
    });

    now.getTimezoneOffset = () => 0;
    assert.deepEqual(resolveTimeZone('Auto', now), {
      label: 'UTC+00:00',
      offsetMinutes: 0,
    });
  });

  it('includes Auto, excludes manual UTC, and retains fractional major offsets', () => {
    assert.equal(TIME_ZONES[0], 'Auto');
    assert.equal(TIME_ZONES.includes('UTC+00:00'), false);
    assert.equal(TIME_ZONES.includes('UTC+05:45'), true);
    assert.equal(parseUtcOffset('UTC-03:30'), -210);
  });

  for (const fontScale of ['1x', '1.25x', '1.5x', '1.75x', '2x'] as const) {
    it(`round-trips valid exported settings at ${fontScale}`, () => {
      const settings = {
        fontScale,
        locale: 'ja',
        timeZone: 'Auto',
      } as const;

      assert.deepEqual(store.parse(JSON.stringify(settings)), settings);
    });
  }

  it('keeps an app\'s own settings, as the app reads them', () => {
    const base = { fontScale: '1x', locale: 'en', timeZone: 'Auto' } as const;
    assert.deepEqual(store.parse(JSON.stringify({ ...base, wide: true, unknown: 1 })), { ...base, wide: true });
    assert.deepEqual(store.parse(JSON.stringify({ ...base, wide: 'yes' })), base);
  });

  it('rejects invalid imported settings instead of partially applying them', () => {
    assert.throws(
      () => store.parse('{"fontScale":"4x"}'),
      /unsupported font scale/,
    );
    assert.throws(() => store.parse('[]'), /must contain an object/);
  });

  it('localizes import validation errors', () => {
    assert.throws(
      () => store.parse('{"fontScale":"4x"}', 'de'),
      /nicht unterstützte Schriftgröße/,
    );
  });
});
