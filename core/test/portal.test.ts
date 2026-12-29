import assert from 'node:assert/strict';
import { it } from 'node:test';
import { portalAddressOf } from '../lib/portal';

it('a portal address is exactly 12 hexadecimal digits', () => {
  assert.equal(portalAddressOf('006DFA556C30'), '006DFA556C30');
  assert.equal(portalAddressOf(' 006dfa556c30 '), '006DFA556C30');
  for (const value of ['', 'TBA', '006DFA556C3', '006DFA556C30A', '006DFA556C3G', '006D FA556C30']) assert.equal(portalAddressOf(value), null, value);
});
