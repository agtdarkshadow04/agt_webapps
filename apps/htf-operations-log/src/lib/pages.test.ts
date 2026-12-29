import assert from 'node:assert/strict';
import { it } from 'node:test';
import { EVERY_LOG } from './logSearch';
import { HOME, nameView, viewFromSearch, viewHref } from './pages';
import type { View } from './pages';

it('every page has an address that leads back to it', () => {
  const views: View[] = [
    HOME, { kind: 'home', filters: { ...EVERY_LOG, q: 'a & b', galaxy: 'Hyades', from: '2026-01-01' } }, nameView({ kind: 'civilization', name: 'A+B' }),
    { kind: 'log', id: 'a&b' }, { kind: 'timeline' }, { kind: 'stats' }, { kind: 'login' }, { kind: 'images' },
  ];
  for (const view of views) assert.deepEqual(viewFromSearch(new URL(viewHref(view), 'http://localhost').search), view);
  assert.deepEqual(viewFromSearch('?page=unknown'), HOME);
});
