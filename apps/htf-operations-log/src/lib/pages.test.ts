import assert from 'node:assert/strict';
import { it } from 'node:test';
import { EVERY_LOG } from './logSearch';
import { HOME, MY_LOGS, NOT_SUBMITTED, SENT_BACK, TO_REVIEW, nameView, viewFromSearch, viewHref } from './pages';
import type { View } from './pages';

it('every page has an address that leads back to it', () => {
  const views: View[] = [
    HOME, { kind: 'home', filters: { ...EVERY_LOG, q: 'a & b', galaxy: 'Hyades', from: '2026-01-01' } }, nameView({ kind: 'civilization', name: 'A+B' }),
    { kind: 'log', id: 'a&b' }, { kind: 'write', id: null }, { kind: 'write', id: 'a&b' }, MY_LOGS, SENT_BACK, TO_REVIEW, { kind: 'timeline' }, { kind: 'stats' }, { kind: 'login' }, { kind: 'images' }, { kind: 'drafts' }, NOT_SUBMITTED,
  ];
  for (const view of views) assert.deepEqual(viewFromSearch(new URL(viewHref(view), 'http://localhost').search), view);
  assert.deepEqual(viewFromSearch('?page=unknown'), HOME);
});

it('still knows the addresses of the lists that 1.x had as pages', () => {
  assert.deepEqual(viewFromSearch('?page=my-logs'), MY_LOGS);
  assert.deepEqual(viewFromSearch('?page=review'), TO_REVIEW);
  assert.equal(viewHref(viewFromSearch('?page=manage')), '/?status=any');
});
