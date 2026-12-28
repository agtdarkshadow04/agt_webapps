import assert from 'node:assert/strict';
import { it } from 'node:test';
import { viewFromSearch, viewHref } from './pages';
import type { View } from './pages';

it('every page has an address that leads back to it', () => {
  const views: View[] = [
    { kind: 'home' }, { kind: 'note', id: 'a&b' }, { kind: 'write', id: null }, { kind: 'write', id: 'a&b' }, { kind: 'login' }, { kind: 'images' },
  ];
  for (const view of views) assert.deepEqual(viewFromSearch(new URL(viewHref(view), 'http://localhost').search), view);
  assert.deepEqual(viewFromSearch('?page=unknown'), { kind: 'home' });
});
