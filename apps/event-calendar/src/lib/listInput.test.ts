import assert from 'node:assert/strict';
import { it } from 'node:test';
import { checkChange, checkHoliday, splitChanges } from './listInput';

const HOLIDAY = { name: 'Founding Day', civilization: 'AGT', date: '2018-11-05', type: 'Anniversary', published: true };
const wrongOf = ({ errors }: ReturnType<typeof checkHoliday> | ReturnType<typeof checkChange>) => errors.map(({ field, code }) => `${field} ${code}`);

it('a holiday needs every field, and a real date', () => {
  assert.deepEqual(checkHoliday({ ...HOLIDAY, name: ' Founding Day ' }), { content: HOLIDAY, errors: [] });
  assert.deepEqual(wrongOf(checkHoliday({ name: ' ', civilization: '', date: '', type: '', published: false })),
    ['name required', 'civilization required', 'type required', 'date required']);
  assert.deepEqual(wrongOf(checkHoliday({ ...HOLIDAY, date: '2018-02-30', type: 'x'.repeat(201) })), ['type too_long', 'date invalid_format']);
});

it('an entry of the change log has a date and at least one change', () => {
  assert.deepEqual(checkChange({ date: '2026-03-04', changes: ' New filters,\r\nFixed links ', published: true }),
    { content: { date: '2026-03-04', changes: 'New filters,\nFixed links', published: true }, errors: [] });
  assert.deepEqual(wrongOf(checkChange({ date: 'soon', changes: ' , ', published: true })), ['date invalid_format', 'changes required']);
  assert.deepEqual(wrongOf(checkChange({ date: '', changes: 'x'.repeat(10_001), published: true })), ['date required', 'changes too_long']);
  assert.deepEqual(splitChanges('New filters, Fixed links\n\n Third'), ['New filters', 'Fixed links', 'Third']);
});
