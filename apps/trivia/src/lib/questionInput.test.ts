import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { canSeeQuestion, defaultCredit, questionActions, statusAfterEdit } from './questionAccess';
import { EVERY_QUESTION, checkFilters, filterParams, filtersFromParams } from './questionFilters';
import { emptyForm, formErrors, formOf, inputOf } from './questionForm';
import { changedQuestionFields, checkQuestion, questionNotices } from './questionInput';
import { QUESTION_STATUSES } from './questionRules';
import type { QuestionInput } from './questions';

const ID = '40000000-0000-4000-8000-000000000001';
const input = (more: Partial<QuestionInput> = {}): QuestionInput => ({
  categoryId: ID, prompt: 'Which one?', type: 'choice', choices: [{ text: 'A', isCorrect: true }, { text: 'B', isCorrect: false }], isTrue: null, numeric: null,
  acceptedAnswers: [], items: [], pairs: [], explanation: '', sourceUrl: '', imageId: null, imageAlt: '', ...more,
});
const problems = (more: Partial<QuestionInput>) => checkQuestion(input(more)).errors.map(({ field, code }) => `${field} ${code}`);
/** The input of a type other than `choice`. */
const ofType = (type: QuestionInput['type'], more: Partial<QuestionInput>) => problems({ type, choices: [], ...more });

describe('a question', () => {
  it('is trimmed, and a complete one of every type is right', () => {
    const { question, errors } = checkQuestion(input({ prompt: '  Which one? ', explanation: '  Because.  ', authorCredit: ' ' }));
    assert.deepEqual([question.prompt, question.explanation, question.authorCredit, errors], ['Which one?', '  Because.', null, []]);
    assert.deepEqual(ofType('true_false', { isTrue: false }), []);
    assert.deepEqual(ofType('numeric', { numeric: { answer: 9.5, tolerance: 0, unit: 'km' } }), []);
    assert.deepEqual(ofType('short_answer', { acceptedAnswers: ['Atlas'] }), []);
    assert.deepEqual(ofType('fill_blank', { prompt: 'The ___ sees.', acceptedAnswers: ['Atlas'] }), []);
    assert.deepEqual(ofType('ordering', { items: ['a', 'b', 'c'] }), []);
    assert.deepEqual(ofType('matching', { pairs: ['a', 'b', 'c'].map((left) => ({ left, right: `${left}2` })) }), []);
  });

  it('says what is wrong at its field', () => {
    assert.deepEqual(problems({ categoryId: '', prompt: ' ' }), ['categoryId required', 'prompt required']);
    assert.deepEqual(problems({ prompt: 'x'.repeat(301) }), ['prompt too_long']);
    assert.deepEqual(problems({ choices: [{ text: 'Same', isCorrect: false }, { text: 'same', isCorrect: false }] }), ['choices.1 duplicate', 'choices correct_choice_required']);
    assert.deepEqual(problems({ choices: [{ text: 'A', isCorrect: true }] }), ['choices too_few']);
    assert.deepEqual(problems({ items: ['a'], isTrue: false }), ['isTrue not_allowed', 'items not_allowed']);
    assert.deepEqual(ofType('true_false', {}), ['isTrue required']);
    assert.deepEqual(ofType('numeric', { numeric: { answer: NaN, tolerance: -1, unit: 'x'.repeat(21) } }), ['numeric.answer required', 'numeric.tolerance out_of_range', 'numeric.unit too_long']);
    assert.deepEqual(ofType('short_answer', { acceptedAnswers: ['The Atlas', 'atlas', '?!'] }), ['acceptedAnswers.1 duplicate', 'acceptedAnswers.2 invalid_format']);
    assert.deepEqual(ofType('fill_blank', { prompt: 'No blank', acceptedAnswers: ['x'] }), ['prompt invalid_format']);
    assert.deepEqual(ofType('ordering', { items: ['a', '', 'a'] }), ['items.1 required', 'items.2 duplicate']);
    assert.deepEqual(ofType('matching', { pairs: [{ left: 'a', right: 'x' }, { left: 'b', right: 'X' }] }), ['pairs too_few', 'pairs.1.right duplicate']);
    assert.deepEqual(problems({ explanation: 'x'.repeat(1001), sourceUrl: 'javascript:alert(1)', imageId: ID, authorCredit: 'x'.repeat(65) }),
      ['explanation too_long', 'sourceUrl invalid_url', 'imageAlt required', 'authorCredit too_long']);
  });

  it('has hints that do not keep it from being saved', () => {
    assert.deepEqual(questionNotices({ prompt: 'word '.repeat(16), explanation: '' }).map(({ code }) => code), ['too_many_words', 'recommended']);
    assert.deepEqual(questionNotices({ prompt: 'Short?', explanation: 'Yes.' }), []);
  });

  it('names the fields that changed', () => {
    const { question } = checkQuestion(input());
    assert.deepEqual(changedQuestionFields(question, { ...question, prompt: 'New?', explanation: 'Why' }), ['prompt', 'explanation']);
  });
});

describe('who may work on a question', () => {
  const viewer = (role: 'Player' | 'Editor' | 'Moderator', id = 'me') => ({ id, role });
  it('depends on the role, the writer and the status', () => {
    const own = (status: typeof QUESTION_STATUSES[number]) => ({ status, createdById: 'me' });
    assert.deepEqual(QUESTION_STATUSES.map((status) => questionActions(viewer('Editor'), own(status))),
      [['edit', 'submit', 'delete'], ['edit', 'delete'], [], ['edit', 'submit', 'delete']]);
    assert.deepEqual(QUESTION_STATUSES.map((status) => questionActions(viewer('Moderator', 'other'), own(status))),
      [['edit', 'submit', 'delete'], ['edit', 'approve', 'reject', 'delete'], ['edit', 'unpublish', 'delete'], ['edit', 'submit', 'delete']]);
    for (const role of ['Player', 'Editor'] as const) assert.deepEqual(questionActions(viewer(role, 'other'), own('draft')), []);
    assert.equal(canSeeQuestion(viewer('Player'), own('draft')), false, 'a former Editor');
  });
  it('a changed rejection is a draft, and the credit is the writer', () => {
    assert.deepEqual(QUESTION_STATUSES.map(statusAfterEdit), ['draft', 'pending', 'approved', 'draft']);
    assert.deepEqual([defaultCredit(' Ada '), defaultCredit('x'.repeat(70))?.length, defaultCredit(' ')], ['Ada', 64, null]);
  });
});

describe('the form', () => {
  it('sends only the fields of its type, with numbers in the writer’s notation', () => {
    const form = { ...emptyForm('Ada'), categoryId: ID, prompt: 'How far?', answer: '1,5', tolerance: '' };
    const sent = inputOf({ ...form, type: 'numeric' }, ',', false);
    assert.deepEqual([sent.numeric, sent.choices, 'authorCredit' in sent], [{ answer: 1.5, tolerance: 0, unit: '' }, [], false]);
    assert.equal(inputOf(form, ',', true).authorCredit, 'Ada');
    assert.deepEqual(formErrors({ ...form, type: 'numeric', answer: 'many' }, ',', false).map(({ field, code }) => [field, code]), [['numeric.answer', 'invalid_format']]);
    const back = formOf({ ...checkQuestion(sent).question, imageUrl: null }, ',');
    assert.deepEqual([back.type, back.answer, back.choices.length], ['numeric', '1,5', 2]);
  });
});

describe('the filters', () => {
  it('go through the address, without what makes no sense', () => {
    const filters = { q: 'a b', status: 'pending', categoryId: ID, author: 'me', reports: 'open' };
    assert.deepEqual(filtersFromParams(filterParams(filters)), filters);
    assert.deepEqual(filtersFromParams(new URLSearchParams('status=x&categoryId=space&author=you&reports=x')), EVERY_QUESTION);
    assert.deepEqual(checkFilters({ q: 'x'.repeat(201), status: 'x' }).errors.map(({ field, code }) => [field, code]), [['q', 'too_long'], ['status', 'not_allowed']]);
  });
});
