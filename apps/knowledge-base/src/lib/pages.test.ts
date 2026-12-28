import assert from 'node:assert/strict';
import { it } from 'node:test';
import { EVERY_ARTICLE, listFromParams, sortOf } from './articleList';
import { viewFromSearch, viewHref } from './pages';
import type { View } from './pages';

it('every page has an address that leads back to it', () => {
  const views: View[] = [
    { kind: 'home', list: EVERY_ARTICLE },
    { kind: 'home', list: { q: 'warp & hyperdrive', sort: null } },
    { kind: 'home', list: { q: 'warp', sort: { sort: 'relevance', order: 'desc' } } },
    { kind: 'home', list: { q: '', sort: { sort: 'title', order: 'desc' } } },
    { kind: 'article', id: 'a&b' }, { kind: 'write', id: null }, { kind: 'write', id: 'a&b' }, { kind: 'login' }, { kind: 'images' },
  ];
  for (const view of views) assert.deepEqual(viewFromSearch(new URL(viewHref(view), 'http://localhost').search), view);
  assert.deepEqual(viewFromSearch('?page=unknown'), { kind: 'home', list: EVERY_ARTICLE });
});

it('an order that an address makes up is the usual one', () => {
  for (const search of ['sort=body&order=asc', 'sort=title', 'sort=relevance&order=desc', 'q=warp&sort=relevance&order=asc']) {
    assert.equal(listFromParams(new URLSearchParams(search)).sort, null, search);
  }
});

it('a search shows its best matches first, unless the reader chose another order', () => {
  assert.equal(sortOf(EVERY_ARTICLE).sort, 'updatedAt');
  assert.equal(sortOf({ q: 'warp', sort: null }).sort, 'relevance');
  assert.equal(sortOf({ q: 'warp', sort: { sort: 'title', order: 'asc' } }).sort, 'title');
});
