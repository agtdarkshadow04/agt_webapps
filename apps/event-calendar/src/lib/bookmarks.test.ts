import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readBookmarks, withoutLegacyIds, writeBookmarks } from './bookmarks';
import type { EventSummary } from './events';

const [one, two] = ['a1b2a1b2-0000-4000-8000-000000000001', 'e5f6a7b8-0000-4000-8000-000000000002'];

describe('bookmarks', () => {
  it('come back from the file that they were written to', () => {
    assert.equal(writeBookmarks([one, two]), `EVENT_ID\r\n${one}\r\n${two}`);
    for (const ids of [[], [one], [one, two]]) assert.deepEqual(readBookmarks(writeBookmarks(ids)), ids);
  });

  it('are read from what version 3 and spreadsheets write, each once', () => {
    assert.deepEqual(readBookmarks(`\uFEFFEVENT_ID\n"${one.toUpperCase()}"\n\nc3d4\n${one}\n`), [one, 'C3D4']);
  });

  it('are not read from any other file', () => {
    for (const csv of ['', one, `ID\n${one}`, `EVENT_ID,NAME\n${one},Rally`, `EVENT_ID\n${one},Rally`, 'EVENT_ID\nRally', 'EVENT_ID\n"broken']) {
      assert.equal(readBookmarks(csv), null, csv);
    }
  });

  it('get the IDs of their events, and keep one whose event is gone', () => {
    const events = [{ id: one, legacyId: 'C3D4' }, { id: two, legacyId: null }] as EventSummary[];
    assert.deepEqual(withoutLegacyIds(['C3D4', 'FFFF', two, one], events), [one, 'FFFF', two]);
  });
});
