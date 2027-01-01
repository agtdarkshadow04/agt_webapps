import assert from 'node:assert/strict';
import { it } from 'node:test';
import { HOME, viewFromSearch, viewHref } from './pages';
import type { View } from './pages';

it('every page has an address that leads back to it', () => {
  const views: View[] = [HOME, { kind: 'home', q: 'black holes & more' }, { kind: 'category', shortName: 'Space-2' }, { kind: 'login' }, { kind: 'images' }];
  for (const view of views) assert.deepEqual(viewFromSearch(new URL(viewHref(view), 'http://localhost').search), view);
  assert.deepEqual(viewFromSearch('?page=unknown'), HOME);
  assert.deepEqual(viewFromSearch('?page=play'), HOME, 'an address from before the suite');
});
