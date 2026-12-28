import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { changedFields } from './diff';

describe('proposed edits (#8)', () => {
  it('lists the changed fields in the form\'s order', () => {
    const published = { title: 'A', summary: '', body: 'Text', location: 'Eissentam' };
    assert.deepEqual(changedFields(published, { ...published, location: 'Euclid', title: 'B' }), ['title', 'location']);
    assert.deepEqual(changedFields(published, published), []);
  });
});
