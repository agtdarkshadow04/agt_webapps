import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { safeHttpUrl } from '../lib/urls';

describe('safeHttpUrl', () => {
  it('keeps absolute http and https URLs only (SEC-13)', () => {
    assert.equal(safeHttpUrl(' https://example.org '), 'https://example.org/');
    assert.equal(safeHttpUrl('http://example.com/a?b=c'), 'http://example.com/a?b=c');
    assert.equal(safeHttpUrl('javascript:alert(1)'), null);
    assert.equal(safeHttpUrl('ftp://example.com'), null);
    assert.equal(safeHttpUrl('/relative'), null);
    assert.equal(safeHttpUrl('https://user:pass@example.com'), null, 'no credentials');
    assert.equal(safeHttpUrl(''), null);
  });
});
