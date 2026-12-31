import assert from 'node:assert/strict';
import { it } from 'node:test';
import { checkHoliday } from './listInput';

const HOLIDAY = { name: 'Founding Day', civilization: 'AGT', date: '2018-11-05', type: 'Anniversary', published: true };
const wrongOf = ({ errors }: ReturnType<typeof checkHoliday>) => errors.map(({ field, code }) => `${field} ${code}`);

it('a holiday needs every field, and a real date', () => {
  assert.deepEqual(checkHoliday({ ...HOLIDAY, name: ' Founding Day ' }), { content: HOLIDAY, errors: [] });
  assert.deepEqual(wrongOf(checkHoliday({ name: ' ', civilization: '', date: '', type: '', published: false })),
    ['name required', 'civilization required', 'type required', 'date required']);
  assert.deepEqual(wrongOf(checkHoliday({ ...HOLIDAY, date: '2018-02-30', type: 'x'.repeat(201) })), ['type too_long', 'date invalid_format']);
});
