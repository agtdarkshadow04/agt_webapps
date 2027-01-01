import assert from 'node:assert/strict';
import { it } from 'node:test';
import { HOME, PLAY, viewFromSearch, viewHref } from './pages';
import type { View } from './pages';

it('every page has an address that leads back to it', () => {
  const views: View[] = [HOME, PLAY, { kind: 'play', q: 'black holes & more' }, { kind: 'daily' }, { kind: 'ranked' }, { kind: 'scores' }, { kind: 'category', shortName: 'Space-2' }, { kind: 'login' }, { kind: 'images' }];
  for (const view of views) assert.deepEqual(viewFromSearch(new URL(viewHref(view), 'http://localhost').search), view);
  assert.deepEqual(viewFromSearch('?page=unknown'), HOME);
});
