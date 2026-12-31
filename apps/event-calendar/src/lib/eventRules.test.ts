import assert from 'node:assert/strict';
import { it } from 'node:test';
import { adminEventActions, canSeeEvent, eventActions } from './eventRules';
import type { EventViewer } from './eventRules';
import type { EventStatus } from './events';

const EDITOR: EventViewer = { id: 'ed', role: 'Editor' };
const MODERATOR: EventViewer = { id: 'mo', role: 'Moderator' };

it('what a member may do follows from their role, whose event it is and its status', () => {
  const rows: [EventStatus, string, string, string][] = [
    // status, an Editor's own, a Moderator's own, a Moderator with someone else's
    ['pending', 'edit withdraw', 'edit publish reject withdraw', 'edit publish reject'],
    ['published', '', 'unpublish', 'unpublish'],
    ['unpublished', '', '', ''],
    ['rejected', '', '', ''],
  ];
  for (const [status, own, moderatorsOwn, others] of rows) {
    const actions = (viewer: EventViewer, submittedById: string | null) => eventActions(viewer, { status, submittedById }).join(' ');
    assert.equal(actions(EDITOR, 'ed'), own, status);
    assert.equal(actions(MODERATOR, 'mo'), moderatorsOwn, status);
    assert.equal(actions(MODERATOR, null), others, status);
    assert.equal(actions(EDITOR, 'other'), '', status);
    assert.equal(canSeeEvent(EDITOR, { status, submittedById: null }), status === 'published', status);
    assert.equal(canSeeEvent(EDITOR, { status, submittedById: 'ed' }), true, status);
    assert.equal(canSeeEvent(MODERATOR, { status, submittedById: 'ed' }), true, status);
  }
});

it('the Admin works on every event', () => {
  const actions = (['pending', 'published', 'unpublished', 'rejected'] as const).map((status) => adminEventActions({ status }).join(' '));
  assert.deepEqual(actions, ['edit publish reject delete', 'edit unpublish delete', 'edit publish delete', 'edit publish delete']);
});
