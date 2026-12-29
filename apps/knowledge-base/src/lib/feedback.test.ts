import assert from 'node:assert/strict';
import { it } from 'node:test';
import { withNextPage } from './feedback';

it('an article that comes again on the next page is shown once, with its newer counts', () => {
  const row = (id: string, no: number) => ({ id, title: id, yes: 0, no });
  const joined = withNextPage({ items: [row('a', 3), row('b', 2)], nextCursor: 'x' }, { items: [row('b', 1), row('c', 1)], nextCursor: null });
  assert.deepEqual(joined, { items: [row('a', 3), row('b', 1), row('c', 1)], nextCursor: null });
});
