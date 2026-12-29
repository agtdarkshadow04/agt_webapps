import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isUuidV4, uniqueNames } from '../lib/validation';

describe('isUuidV4', () => {
  it('accepts only RFC 9562 version 4 UUIDs (DATA-6)', () => {
    assert.equal(isUuidV4('3f2b8c1e-9d4a-4f6b-8a2c-1e5d7f9b0a3c'), true);
    assert.equal(isUuidV4('3F2B8C1E-9D4A-4F6B-8A2C-1E5D7F9B0A3C'), true, 'case-insensitive');
    assert.equal(isUuidV4('3f2b8c1e-9d4a-1f6b-8a2c-1e5d7f9b0a3c'), false, 'version 1');
    assert.equal(isUuidV4('3f2b8c1e-9d4a-4f6b-ca2c-1e5d7f9b0a3c'), false, 'variant 110x');
    assert.equal(isUuidV4('abcd'), false);
  });
});


describe('uniqueNames', () => {
  it('gives each name out once, shortened where it must be', () => {
    const nameOf = uniqueNames(10);
    assert.equal(nameOf('Ana'), 'Ana');
    assert.equal(nameOf(' ANA '), 'ANA (2)', 'capitals make no difference');
    assert.equal(nameOf('Atlas Walker'), 'Atlas Walk');
    assert.equal(nameOf('Atlas Walkers'), 'Atlas (2)', 'and the number still fits');
    assert.equal(nameOf('A\tB'), 'A B');
  });
});
