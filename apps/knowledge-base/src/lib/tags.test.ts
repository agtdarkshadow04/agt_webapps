import assert from 'node:assert/strict';
import { it } from 'node:test';
import { colorOfName, tagErrors } from './tags';

it('a tag has a name of up to 40 characters and a colour', () => {
  const codes = (name: string, color = '#ffb451') => tagErrors({ name, color }).map(({ field, code }) => `${field} ${code}`);
  assert.deepEqual(codes(' Ships '), []);
  assert.deepEqual(codes('🚀'.repeat(40)), []);
  assert.deepEqual(codes('🚀'.repeat(41)), ['name too_long']);
  assert.deepEqual(codes(' ', 'red'), ['name required', 'color invalid_format']);
});

it('a name always gives the same light colour', () => {
  for (const name of ['', 'Ships', 'Euclid hub', '飛船']) {
    assert.match(colorOfName(name), /^#([789a-f][0-9a-f]){3}$/);
    assert.equal(colorOfName(name), colorOfName(name));
  }
  assert.notEqual(colorOfName('Ships'), colorOfName('Bases'));
});
