import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { settingsStore } from './settings';

const base = { fontScale: '1x', locale: 'en', timeZone: 'Auto' } as const;

describe('Dispatch\'s own display settings', () => {
  it('drops the former Article layout setting (#55, #60)', () => {
    // The Article layout setting is gone (#60): a value saved by an earlier build is dropped.
    assert.deepEqual(settingsStore.parse(JSON.stringify({ ...base, articleLayout: 'feed' })), base);
  });

  it('keeps the toolbar pin only when it is on (#55)', () => {
    assert.deepEqual(settingsStore.defaults(), base);
    assert.deepEqual(settingsStore.parse(JSON.stringify({ ...base, pinToolbar: true })), { ...base, pinToolbar: true });
    assert.deepEqual(settingsStore.parse(JSON.stringify({ ...base, pinToolbar: false })), base);
    assert.deepEqual(settingsStore.parse(JSON.stringify({ ...base, pinToolbar: 'yes' })), base);
  });
});
