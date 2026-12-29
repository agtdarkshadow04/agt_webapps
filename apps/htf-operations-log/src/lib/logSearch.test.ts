import assert from 'node:assert/strict';
import { it } from 'node:test';
import { EVERY_LOG, checkFilters, filterParams, filtersFromParams, namePageOf } from './logSearch';

it('trims filters, spells a galaxy as the game does, and says what is wrong', () => {
  assert.deepEqual(checkFilters({ q: ' core ', galaxy: 'hyades', from: '2026-01-01', to: '2026-01-01' }),
    { filters: { ...EVERY_LOG, q: 'core', galaxy: 'Hyades', from: '2026-01-01', to: '2026-01-01' }, errors: [] });
  const wrong = checkFilters({ q: 'x'.repeat(201), eventType: 'base', significance: 'major', galaxy: 'Andromeda', region: 'x'.repeat(101), from: '2026-02-30', to: 'x' });
  assert.deepEqual(wrong.errors.map(({ field, code }) => `${field} ${code}`), [
    'q too_long', 'region too_long', 'eventType not_allowed', 'significance not_allowed', 'galaxy not_allowed', 'from invalid_format', 'to invalid_format',
  ]);
  assert.deepEqual(checkFilters({ from: '2026-02-01', to: '2026-01-01' }).errors.map(({ field, code }) => `${field} ${code}`), ['to out_of_range']);
});

it('leaves out of an address what makes no sense', () => {
  const filters = filtersFromParams(new URLSearchParams('galaxy=Andromeda&eventType=Base&status=lost&author=Fulgre&to=2026-01-01'));
  assert.equal(filterParams(filters).toString(), 'eventType=Base&to=2026-01-01');
  assert.equal(filterParams(filtersFromParams(new URLSearchParams('author=me&status=any'))).toString(), 'status=any&author=me');
});

it('has a page for a name, if nothing else is filtered by', () => {
  assert.deepEqual(namePageOf({ ...EVERY_LOG, traveller: 'Fulgre' }), { kind: 'traveller', name: 'Fulgre' });
  assert.deepEqual(namePageOf({ ...EVERY_LOG, civilization: 'AGT' }), { kind: 'civilization', name: 'AGT' });
  for (const others of [{}, { traveller: 'Fulgre', q: 'x' }, { traveller: 'Fulgre', from: '2026-01-01' }, { region: 'Zehkovs' }, { traveller: 'Fulgre', status: 'any' }]) {
    assert.equal(namePageOf({ ...EVERY_LOG, ...others }), null);
  }
});
