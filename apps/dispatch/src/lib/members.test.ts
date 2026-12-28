import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { MEMBER_ROLES, roleAtLeast } from './api';
import { iamCredentialError } from './validation';

describe('member roles and rules (#6, MEM-1, MEM-3, IAM-6)', () => {
  it('orders the roles Reader < Reporter < Editor < Chief Editor', () => {
    assert.deepEqual([...MEMBER_ROLES], ['Reader', 'Reporter', 'Editor', 'Chief Editor']);
    assert.equal(roleAtLeast('Chief Editor', 'Reader'), true);
    assert.equal(roleAtLeast('Editor', 'Editor'), true);
    assert.equal(roleAtLeast('Reporter', 'Editor'), false);
    assert.equal(roleAtLeast('Reader', 'Reporter'), false);
  });

  it('accepts any AGT credential of 1–42 code points without control characters, untrimmed', () => {
    assert.equal(iamCredentialError(' q"uo,te+s\\ok ', 'password'), null);
    assert.equal(iamCredentialError('🚀'.repeat(42), 'travellerName'), null);
    assert.equal(iamCredentialError('🚀'.repeat(43), 'travellerName')?.code, 'too_long');
    assert.equal(iamCredentialError('a\rb', 'travellerName')?.code, 'invalid_format');
    assert.equal(iamCredentialError('', 'password')?.code, 'required');
  });
});
