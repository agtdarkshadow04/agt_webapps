import assert from 'node:assert/strict';
import { it } from 'node:test';
import { decodeSortedCursor, encodeSortedCursor } from '../server/cursor';

const TITLE = { sort: 'title', order: 'asc' };
const position = { pinned: 1, key: 'Ärger, "quoted"', id: 'b3b0c1de-6f1f-4a57-9f0e-0d6a4f7c2a11' };

it('the cursor of a sorted list leads back to where the list stopped', () => {
  assert.deepEqual(decodeSortedCursor(encodeSortedCursor(TITLE, position), TITLE), position);
  assert.equal(decodeSortedCursor(undefined, TITLE), null);
});

it('a cursor of another order, or a made-up one, is a wrong request', () => {
  const of = (...value: unknown[]) => Buffer.from(JSON.stringify(value)).toString('base64url');
  for (const cursor of [
    encodeSortedCursor({ sort: 'title', order: 'desc' }, position), encodeSortedCursor({ sort: 'createdAt', order: 'asc' }, position),
    '', 'nonsense', of('title', 'asc'), of('title', 'asc', 2, 'a', position.id), of('title', 'asc', 1, 5, position.id), of('title', 'asc', 1, 'a', 'no-id'),
  ]) {
    assert.throws(() => decodeSortedCursor(cursor, TITLE), { statusCode: 400 }, cursor);
  }
});
