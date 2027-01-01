import assert from 'node:assert/strict';
import { it } from 'node:test';
import { HOME, PLAY, QUESTIONS, viewFromSearch, viewHref } from './pages';
import type { View } from './pages';

const ID = '40000000-0000-4000-8000-000000000001';

it('every page has an address that leads back to it', () => {
  const views: View[] = [HOME, PLAY, { kind: 'play', q: 'black holes & more' }, { kind: 'daily' }, { kind: 'ranked' }, { kind: 'scores' }, { kind: 'category', shortName: 'Space-2' }, { kind: 'login' }, { kind: 'images' },
    QUESTIONS, { kind: 'questions', filters: { q: 'a & b', status: 'pending', categoryId: ID, author: 'me', reports: 'open' } }, { kind: 'question', id: ID }, { kind: 'write', id: null }, { kind: 'write', id: ID }];
  for (const view of views) assert.deepEqual(viewFromSearch(new URL(viewHref(view), 'http://localhost').search), view);
  assert.deepEqual(viewFromSearch('?page=unknown'), HOME);
});
