import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { emptySearch, hasSearchFilters, searchFilterErrors } from './articleSearch';

describe('searchFilterErrors', () => {
  it('accepts no filters and a complete search', () => {
    assert.deepEqual(searchFilterErrors(emptySearch()), []);
    assert.deepEqual(searchFilterErrors({
      q: 'hub', from: '2026-01-01', to: '2026-01-01', category: '36adbdfe-fab0-48ad-9a75-1fdcfb8f72fb', civilization: '',
    }), []);
  });

  it('names each bad filter', () => {
    const errors = searchFilterErrors({ q: 'x'.repeat(201), from: '2026-02-30', to: 'today', category: 'news', civilization: '1' });
    assert.deepEqual(errors.map((error) => `${error.field}:${error.code}`),
      ['q:too_long', 'from:invalid_format', 'to:invalid_format', 'category:invalid_format', 'civilization:invalid_format']);
  });

  it('refuses a last date before the first', () => {
    assert.deepEqual(searchFilterErrors({ ...emptySearch(), from: '2026-03-02', to: '2026-03-01' }).map((error) => `${error.field}:${error.code}`), ['to:out_of_range']);
  });

  it('knows when any filter is set', () => {
    assert.equal(hasSearchFilters(emptySearch()), false);
    assert.equal(hasSearchFilters({ ...emptySearch(), q: '  ' }), false);
    assert.equal(hasSearchFilters({ ...emptySearch(), from: '2026-01-01' }), true);
  });
});
