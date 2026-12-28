import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ftsQuery } from '../lib/search';

describe('ftsQuery', () => {
  it('quotes every word as a prefix', () => {
    assert.equal(ftsQuery('Euclid hub'), '"Euclid"* "hub"*');
  });

  it('keeps FTS5 syntax out of the query', () => {
    assert.equal(ftsQuery('title: NOT "hub" OR (x*)'), '"title"* "NOT"* "hub"* "OR"* "x"*');
    assert.equal(ftsQuery(' -- "" () * '), null);
  });

  it('keeps letters and digits of every script, and at most 20 words', () => {
    assert.equal(ftsQuery('Hyades Café 2026 宇宙'), '"Hyades"* "Café"* "2026"* "宇宙"*');
    assert.equal(ftsQuery(Array.from({ length: 30 }, (_, index) => `w${index}`).join(' '))?.split(' ').length, 20);
  });
});
