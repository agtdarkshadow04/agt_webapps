import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { GradableQuestion } from './grading';
import { playerAnswerError, splitBlank } from './questionRules';

describe('player answers', () => {
  const item = (id: string, pairKey: number | null = null) => ({ id, text: id, isCorrect: id === 'a', pairKey });
  const of = (type: GradableQuestion['type'], choices = [item('a'), item('b'), item('c')], matches: ReturnType<typeof item>[] = []): GradableQuestion => (
    { type, choices, matches, numeric: type === 'numeric' ? { answer: 1, tolerance: 0 } : null }
  );
  const code = (error: { field: string; code: string } | null) => error && `${error.field}:${error.code}`;

  it('accepts the field of the question\'s type and refuses another type\'s', () => {
    assert.equal(playerAnswerError(of('choice'), { choiceIds: ['A'] }, true), null);
    assert.equal(code(playerAnswerError(of('choice'), { choiceIds: ['a'], text: 'a' }, false)), 'text:not_allowed');
    assert.equal(code(playerAnswerError(of('numeric'), { choiceIds: ['a'] }, false)), 'choiceIds:not_allowed');
  });

  it('checks chosen choices', () => {
    assert.equal(playerAnswerError(of('choice'), {}, false), null, 'an empty practice answer simply scores nothing');
    assert.equal(code(playerAnswerError(of('choice'), {}, true)), 'choiceIds:too_few');
    assert.equal(code(playerAnswerError(of('true_false'), { choiceIds: ['a', 'A'] }, false)), 'choiceIds:duplicate');
    assert.equal(code(playerAnswerError(of('choice'), { choiceIds: ['z'] }, false)), 'choiceIds:not_allowed');
  });

  it('checks numbers and typed answers', () => {
    assert.equal(playerAnswerError(of('numeric'), { number: 2 }, true), null);
    assert.equal(playerAnswerError(of('numeric'), {}, false), null);
    assert.equal(code(playerAnswerError(of('numeric'), {}, true)), 'number:required');
    assert.equal(playerAnswerError(of('short_answer'), { text: 'Atlas' }, true), null);
    assert.equal(code(playerAnswerError(of('fill_blank'), { text: '  ' }, true)), 'text:required');
    assert.equal(code(playerAnswerError(of('short_answer'), { text: 'x'.repeat(201) }, false)), 'text:too_long');
  });

  it('needs an order to hold every item once', () => {
    assert.equal(playerAnswerError(of('ordering'), { order: ['c', 'A', 'b'] }, true), null);
    assert.equal(playerAnswerError(of('ordering'), {}, false), null);
    assert.equal(code(playerAnswerError(of('ordering'), {}, true)), 'order:too_few');
    assert.equal(code(playerAnswerError(of('ordering'), { order: ['a', 'a', 'b'] }, false)), 'order:duplicate');
    assert.equal(code(playerAnswerError(of('ordering'), { order: ['a', 'b'] }, false)), 'order:not_allowed');
    assert.equal(code(playerAnswerError(of('ordering'), { order: ['a', 'b', 'z'] }, false)), 'order:not_allowed');
  });

  it('needs pairs of the question\'s own items, each matched once', () => {
    const matching = of('matching', [item('l1', 0), item('l2', 1), item('l3', 2)], [item('r1', 0), item('r2', 1), item('r3', 2)]);
    const pairs = [{ leftId: 'l1', rightId: 'r2' }, { leftId: 'l2', rightId: 'r1' }, { leftId: 'L3', rightId: 'R3' }];
    assert.equal(playerAnswerError(matching, { pairs }, true), null);
    assert.equal(playerAnswerError(matching, { pairs: pairs.slice(0, 1) }, false), null);
    assert.equal(code(playerAnswerError(matching, { pairs: pairs.slice(0, 2) }, true)), 'pairs:too_few');
    assert.equal(code(playerAnswerError(matching, { pairs: [pairs[0], { leftId: 'l2', rightId: 'r2' }] }, false)), 'pairs:duplicate');
    assert.equal(code(playerAnswerError(matching, { pairs: [{ leftId: 'r1', rightId: 'l1' }] }, false)), 'pairs:not_allowed');
  });
});

it('a prompt has one blank, or none that counts', () => {
  assert.deepEqual(splitBlank('The ___ guides you.'), { before: 'The ', after: ' guides you.' });
  assert.equal(splitBlank('No blank.'), null);
  assert.equal(splitBlank('___ and ____'), null);
});
