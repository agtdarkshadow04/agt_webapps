import assert from 'node:assert/strict';
import { it } from 'node:test';
import { EVERY_EVENT } from './eventSearch';
import { HOME, viewFromSearch, viewHref } from './pages';
import type { View } from './pages';

it('every page has an address that leads back to it', () => {
  const views: View[] = [
    HOME, { kind: 'home', month: '2026-09', filters: { q: 'a&b', type: 'Race', civilization: 'Ä B', galaxy: 'Euclid', when: 'next30' } },
    { kind: 'event', id: 'a&b' }, { kind: 'login' }, { kind: 'images' },
    { kind: 'submit', id: null }, { kind: 'submit', id: 'a&b' }, { kind: 'submissions' }, { kind: 'moderation' },
  ];
  for (const view of views) assert.deepEqual(viewFromSearch(new URL(viewHref(view), 'http://localhost').search), view);
  assert.equal(viewHref(HOME), '/');
});

it('what an address names wrong is the current month with every event', () => {
  assert.deepEqual(viewFromSearch('?page=unknown'), HOME);
  assert.deepEqual(viewFromSearch('?month=2026-13&when=yesterday'), HOME);
  assert.deepEqual(viewFromSearch(`?q=${'a'.repeat(5000)}`), { ...HOME, filters: { ...EVERY_EVENT, q: 'a'.repeat(200) } });
});

it('links from before version 4 still open their event', () => {
  assert.deepEqual(viewFromSearch('?event_id=C3D4'), { kind: 'event', id: 'C3D4' });
});
