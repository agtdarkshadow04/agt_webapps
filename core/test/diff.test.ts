import assert from 'node:assert/strict';
import { it } from 'node:test';
import { foldUnchanged, lineDiff } from '../lib/diff';

it('lists the lines in order: kept, removed and added', () => {
  assert.deepEqual(lineDiff('one\ntwo\nthree', 'one\n2\nthree\nfour'), [
    { kind: 'same', text: 'one' }, { kind: 'removed', text: 'two' }, { kind: 'added', text: '2' },
    { kind: 'same', text: 'three' }, { kind: 'added', text: 'four' },
  ]);
  assert.deepEqual(lineDiff('same', 'same'), [{ kind: 'same', text: 'same' }]);
  // A repeated line belongs to the equal start or to the equal end, never to both.
  assert.deepEqual(lineDiff('a\na', 'a').map(({ kind }) => kind), ['same', 'removed']);
  assert.deepEqual(lineDiff('a', 'a\na\na').map(({ kind }) => kind), ['same', 'added', 'added']);
});

it('leads from one text to the other, however much of a long one changed', () => {
  const long = (word: string) => Array.from({ length: 5000 }, (_, index) => (index % 1000 === 0 ? 'the same' : `${word} ${index}`)).join('\n');
  for (const [before, after] of [[long('old'), long('new')], ['a\nb\nc\nd\ne', 'b\nx\nd\na'], ['', 'text']]) {
    const lines = lineDiff(before, after);
    const without = (left: string) => lines.filter(({ kind }) => kind !== left).map(({ text }) => text).join('\n');
    assert.equal(without('added'), before);
    assert.equal(without('removed'), after);
  }
});

it('folds what is far from every change', () => {
  const lines = lineDiff('1\n2\n3\n4\n5\n6\n7\n8', '1\n2\n3\n4\n5\n6\n7\n8\n9');
  assert.deepEqual(foldUnchanged(lines, 2).map((part) => [part.folded, part.lines.map(({ text }) => text).join('')]), [[true, '123456'], [false, '789']]);
  // One line alone is shown.
  assert.deepEqual(foldUnchanged(lines, 7).map((part) => part.folded), [false, false]);
  assert.deepEqual(foldUnchanged(lineDiff('1\n2', '1\n2')).map((part) => part.folded), [true]);
});
