import assert from 'node:assert/strict';
import { it } from 'node:test';
import { EVERY_ARTICLE, NO_FILTERS, activeFilters, listFromParams, sortOf } from './articleList';
import { viewFromSearch, viewHref } from './pages';
import type { View } from './pages';

it('every page has an address that leads back to it', () => {
  const views: View[] = [
    { kind: 'home', list: EVERY_ARTICLE },
    { kind: 'home', list: { ...NO_FILTERS, q: 'warp & hyperdrive', sort: null } },
    { kind: 'home', list: { ...NO_FILTERS, q: 'warp', sort: { sort: 'relevance', order: 'desc' } } },
    { kind: 'home', list: { ...NO_FILTERS, q: '', sort: { sort: 'title', order: 'desc' } } },
    { kind: 'home', list: { q: 'warp', sort: null, tag: '6f1c1b0e-5a7e-4d0a-9a53-0c1f7f7d6c11', level: 0, pinned: true, protected: false, verified: false } },
    { kind: 'article', id: 'a&b' }, { kind: 'write', id: null }, { kind: 'write', id: 'a&b' }, { kind: 'write', id: null, draft: 'a&b' }, { kind: 'drafts' }, { kind: 'history', id: 'a&b' }, { kind: 'login' }, { kind: 'images' }, { kind: 'feedback' },
  ];
  for (const view of views) assert.deepEqual(viewFromSearch(new URL(viewHref(view), 'http://localhost').search), view);
  for (const search of ['?page=unknown', '?page=history']) assert.deepEqual(viewFromSearch(search), { kind: 'home', list: EVERY_ARTICLE });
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

it('a filter that an address makes up is none', () => {
  for (const search of ['tag=ships', 'level=6', 'level=', 'level=01', 'pinned=1', 'protected=', 'verified=constructor']) {
    assert.deepEqual(activeFilters(listFromParams(new URLSearchParams(search))), [], search);
  }
});
