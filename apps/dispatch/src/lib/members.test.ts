import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { MEMBER_ROLES, roleAtLeast } from './api';

describe('member roles and rules (#6, MEM-1, MEM-3)', () => {
  it('orders the roles Reader < Reporter < Editor < Chief Editor', () => {
    assert.deepEqual([...MEMBER_ROLES], ['Reader', 'Reporter', 'Editor', 'Chief Editor']);
    assert.equal(roleAtLeast('Chief Editor', 'Reader'), true);
    assert.equal(roleAtLeast('Editor', 'Editor'), true);
    assert.equal(roleAtLeast('Reporter', 'Editor'), false);
    assert.equal(roleAtLeast('Reader', 'Reporter'), false);
  });
});
