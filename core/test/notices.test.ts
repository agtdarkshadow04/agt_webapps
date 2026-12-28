import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { clearNotices, currentNotices, dismissNotice, showNotice, subscribeNotices } from '../lib/notices';

const texts = () => currentNotices().map((notice) => `${notice.source} ${notice.kind}: ${notice.text}`);

describe("the page's messages", () => {
  afterEach(() => clearNotices());

  it('has one message for each part of the page: a new one replaces it', () => {
    showNotice('list', 'info', 'Exporting');
    showNotice('images', 'error', 'No connection');
    showNotice('list', 'success', 'Exported');
    assert.deepEqual(texts(), ['images error: No connection', 'list success: Exported']);
  });

  it('clears one message, those of a part, or all', () => {
    showNotice('list', 'success', 'Saved');
    showNotice('images', 'success', 'Deleted');
    showNotice('page', 'success', 'Signed in');
    dismissNotice(currentNotices()[1].id);
    assert.deepEqual(texts(), ['list success: Saved', 'page success: Signed in']);
    clearNotices('list');
    assert.deepEqual(texts(), ['page success: Signed in']);
    clearNotices();
    assert.deepEqual(texts(), []);
  });

  it('gives a repeated message a new ID, so that it is announced and timed again', () => {
    showNotice('list', 'success', 'Saved');
    const [{ id }] = currentNotices();
    showNotice('list', 'success', 'Saved');
    assert.notEqual(currentNotices()[0].id, id);
    // Closing the message that was replaced leaves the new one.
    dismissNotice(id);
    assert.equal(currentNotices().length, 1);
  });

  it('tells the bar only about changes', () => {
    let calls = 0;
    const unsubscribe = subscribeNotices(() => { calls += 1; });
    clearNotices();
    clearNotices('list');
    assert.equal(calls, 0);
    showNotice('list', 'warning', 'Careful');
    clearNotices('list');
    assert.equal(calls, 2);
    unsubscribe();
    showNotice('list', 'warning', 'Careful');
    assert.equal(calls, 2);
  });
});
