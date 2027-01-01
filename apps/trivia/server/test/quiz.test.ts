import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { describe, it } from 'node:test';
import { asOperationOwner } from '@agt/core/server/dataWrite';
import { recordImageUses } from '@agt/core/server/repository/uploads';
import { closedAfterTests } from '@agt/core/testing/server';
import type { PublicQuiz } from '../../src/lib/api';
import type { PlayerAnswer, QuestionContentFields } from '../../src/lib/questionTypes';
import { ATTEMPT_TTL_MS } from '../attempts';
import { checkAnswer, publicQuiz } from '../quiz';
import { listCategories } from '../repository/categories';
import { QUESTION } from '../repository/images';
import { contentOf, getQuestion } from '../repository/questions';
import type { Question } from '../repository/questions';
import { CSRF, PNG, addCategory, addQuestion, createMember, createTestServer, memberCookie, multipart } from './helpers';
import type { TestServer } from './helpers';

const testServer = closedAfterTests((config: string = '') => createTestServer({ config }));

const check = ({ app }: TestServer, token: string, questionId: string, answer: object, headers: Record<string, string> = CSRF) =>
  app.inject({ method: 'POST', url: '/api/quiz/check', headers, payload: { attemptToken: token, questionId, answer } });
const choices = (question: Question, correct: boolean) => question.choices.filter(({ isCorrect }) => isCorrect === correct).map(({ id }) => id);
const changes = ({ context }: TestServer) => (context.db.prepare('SELECT total_changes() AS changes').get() as { changes: number }).changes;
const sorted = (ids: readonly string[]) => [...ids].sort();
const setStatus = ({ context }: TestServer, id: string, status: string) => context.db.prepare('UPDATE questions SET status = ? WHERE id = ?').run(status, id);

/** What a check returns besides the answer of a multiple-choice question. */
const NO_KEY = { correctOrder: [], correctPairs: [], correctNumber: null, tolerance: null, acceptedAnswers: [], explanation: '', sourceUrl: '' };

describe('the categories', () => {
  it('come by priority and then name, with their approved questions counted', async () => {
    const server = await testServer();
    const space = addCategory(server, { priority: 5 });
    addCategory(server, { shortName: 'eco', name: 'écologie', priority: 5 });
    addCategory(server, { shortName: 'first', name: 'Zeta', priority: 0 });
    addCategory(server, { shortName: 'bio', name: 'Biology', priority: 5 });
    addQuestion(server, space.id);
    for (const status of ['draft', 'pending', 'rejected'] as const) addQuestion(server, space.id, { prompt: `A ${status} one`, status });
    const answer = (await server.app.inject('/api/categories')).json();
    assert.deepEqual(answer.items.map(({ name, questionCount }: { name: string; questionCount: number }) => [name, questionCount]),
      [['Zeta', 0], ['Biology', 0], ['écologie', 0], ['Space', 1]]);
    assert.deepEqual(answer.items[3], { id: space.id, shortName: 'space', name: 'Space', description: 'Questions about space.', priority: 5, questionCount: 1, cover: null });
    assert.equal(answer.nextCursor, null);
  });

  it('keep names and short names unique, ignoring case', async () => {
    const server = await testServer();
    addCategory(server);
    assert.throws(() => addCategory(server, { shortName: 'SPACE', name: 'Other' }), /UNIQUE/);
    assert.throws(() => addCategory(server, { shortName: 'other', name: 'SPACE' }), /UNIQUE/);
    assert.throws(() => addCategory(server, { shortName: 'with space', name: 'Other' }), /CHECK/);
    assert.equal(listCategories(server.context.db).length, 1);
  });
});

describe('a quiz', () => {
  it('has as many approved questions as its length says', async () => {
    const server = await testServer('quiz:\n  shortLength: 2\n  longLength: 3\n');
    const { id } = addCategory(server);
    const approved = ['One?', 'Two?', 'Three?', 'Four?'].map((prompt) => addQuestion(server, id, { prompt }).id);
    addQuestion(server, id, { prompt: 'Hidden?', status: 'pending' });
    assert.deepEqual((await server.app.inject('/api/settings/public')).json().quiz, { shortLength: 2, longLength: 3 });
    for (const [length, count] of [['short', 2], ['long', 3], ['all', 4]] as const) {
      const quiz = (await server.app.inject(`/api/categories/${id.toUpperCase()}/quiz?length=${length}`)).json() as PublicQuiz;
      assert.deepEqual([quiz.length, quiz.category.id, new Set(quiz.questions.map((question) => question.id)).size], [length, id, count]);
      assert.ok(quiz.questions.every((question) => approved.includes(question.id)));
    }
    const first = (random: number) => publicQuiz(server.context, id, 'short', () => random).questions.map((question) => question.id);
    assert.notDeepEqual(first(0), first(0.999));
  });

  it('has nothing in it that a player must not know yet', async () => {
    const server = await testServer();
    await createMember(server);
    const writer = (server.context.db.prepare('SELECT id FROM members').get() as { id: string }).id;
    const { id } = addCategory(server);
    const question = addQuestion(server, id, { authorCredit: 'Ana', createdBy: writer, reviewNote: 'a secret note', explanation: 'Because.', sourceUrl: 'https://example.org/' });
    const response = await server.app.inject(`/api/categories/${id}/quiz?length=all`);
    const [drawn] = (response.json() as PublicQuiz).questions;
    assert.deepEqual({ ...drawn, choices: sorted(drawn.choices.map((choice) => choice.id)) }, {
      id: question.id, type: 'choice', prompt: 'Which one?', choices: sorted(question.choices.map((choice) => choice.id)), matches: [], unit: '', multiAnswer: false,
      image: null, authorCredit: 'Ana',
    });
    for (const secret of ['orrect', 'secret note', writer, 'Because', 'example.org', 'status']) assert.ok(!response.body.includes(secret), secret);
  });

  it('shuffles the choices anew every time', async () => {
    const server = await testServer();
    const { id } = addCategory(server);
    const question = addQuestion(server, id, { choices: ['One', 'Two', 'Three', 'Four'].map((text, index) => ({ text, isCorrect: index === 0 })) });
    const drawn = (random: number) => publicQuiz(server.context, id, 'all', () => random).questions[0].choices.map((choice) => choice.id);
    drawn(0).forEach((choice, index) => assert.notEqual(choice, question.choices[index].id));
    assert.notDeepEqual(drawn(0), drawn(0.999));
    assert.deepEqual(sorted(drawn(0)), sorted(question.choices.map((choice) => choice.id)));
  });

  it('needs a category that exists and a length', async () => {
    const server = await testServer();
    const { id } = addCategory(server);
    for (const unknown of [randomUUID(), 'not-a-uuid']) assert.equal((await server.app.inject(`/api/categories/${unknown}/quiz?length=short`)).statusCode, 404);
    for (const query of ['', '?length=medium', '?length=short&extra=1']) assert.equal((await server.app.inject(`/api/categories/${id}/quiz${query}`)).statusCode, 400, query);
  });
});

describe('the check of an answer', () => {
  it('says whether it is right, gives the correct one with its explanation, and stores nothing', async () => {
    const server = await testServer();
    const { id } = addCategory(server);
    const explanation = '**Because.**\n\n<script>alert(1)</script>';
    const question = addQuestion(server, id, { explanation, sourceUrl: 'https://example.org/' });
    const { token } = publicQuiz(server.context, id, 'all').attempt;
    const before = changes(server);
    const right = await check(server, token, question.id, { choiceIds: choices(question, true) });
    assert.deepEqual(right.json(), { questionId: question.id, correct: true, correctChoiceIds: choices(question, true), ...NO_KEY, explanation, sourceUrl: 'https://example.org/' });
    const wrong = (await check(server, token, question.id.toUpperCase(), { choiceIds: choices(question, false).map((choice) => choice.toUpperCase()) })).json();
    assert.deepEqual([wrong.correct, wrong.correctChoiceIds, wrong.explanation], [false, choices(question, true), explanation]);
    assert.equal((await check(server, token, question.id, {})).json().correct, false, 'no answer is a wrong one');
    assert.equal(changes(server), before);

    const entry = server.context.logs.listAudit({}, 1).items[0];
    assert.deepEqual([entry.action, entry.targetType, entry.targetId, entry.actorType], ['checkQuizAnswer', 'question', question.id, 'anonymous']);
    assert.ok(!JSON.stringify(entry).includes(question.choices[0].id), 'the audit log has no answer');
  });

  it('needs every correct choice and no other', async () => {
    const server = await testServer();
    const { id } = addCategory(server);
    const question = addQuestion(server, id, { choices: [{ text: 'Jupiter', isCorrect: true }, { text: 'Mars', isCorrect: false }, { text: 'Saturn', isCorrect: true }] });
    const quiz = publicQuiz(server.context, id, 'all');
    assert.equal(quiz.questions[0].multiAnswer, true);
    const [jupiter, mars, saturn] = question.choices.map((choice) => choice.id);
    const isRight = async (...choiceIds: string[]) => (await check(server, quiz.attempt.token, question.id, { choiceIds })).json().correct;
    assert.deepEqual([await isRight(jupiter), await isRight(jupiter, saturn, mars), await isRight(saturn, jupiter)], [false, false, true]);
  });

  it('needs the CSRF header and a quiz that this server has drawn within a day', async () => {
    const server = await testServer();
    const { id } = addCategory(server);
    const question = addQuestion(server, id);
    const { token } = publicQuiz(server.context, id, 'all').attempt;
    assert.equal((await check(server, token, question.id, {}, {})).statusCode, 403);
    const [version, payload, signature] = token.split('.');
    for (const forged of ['', 'nonsense', `${version}.${payload}.${signature.slice(0, -2)}AA`, `v0.${payload}.${signature}`]) {
      const response = await check(server, forged, question.id, {});
      assert.deepEqual([response.statusCode, response.json().error, response.json().params], [400, 'attempt_invalid', { reason: 'invalid' }], forged);
    }
    assert.throws(() => checkAnswer(server.context, { attemptToken: token, questionId: question.id, answer: {} }, new Date(Date.now() + ATTEMPT_TTL_MS + 60_000)),
      { statusCode: 400, code: 'attempt_invalid', params: { reason: 'expired' } });
  });

  it('refuses a question that is not in the quiz\'s category or no longer approved', async () => {
    const server = await testServer();
    const { id } = addCategory(server);
    const question = addQuestion(server, id);
    const foreign = addQuestion(server, addCategory(server, { shortName: 'other', name: 'Other' }).id);
    const { token } = publicQuiz(server.context, id, 'all').attempt;
    setStatus(server, question.id, 'pending');
    for (const questionId of [foreign.id, question.id, randomUUID(), 'not-a-uuid']) {
      assert.equal((await check(server, token, questionId, {})).statusCode, 404, questionId);
    }
  });

  it('has a limit for each address', async () => {
    const server = await testServer('rateLimits:\n  quizChecks: { max: 2 }\n');
    const { id } = addCategory(server);
    const question = addQuestion(server, id);
    const { token } = publicQuiz(server.context, id, 'all').attempt;
    const statuses = [];
    for (let index = 0; index < 3; index += 1) statuses.push((await check(server, token, question.id, {})).statusCode);
    assert.deepEqual(statuses, [200, 200, 429]);
  });
});

describe('every type of question', () => {
  const EMPTY = { choices: [], isTrue: null, numeric: null, acceptedAnswers: [], items: [], pairs: [] };
  const CONTENTS = {
    choice: { ...EMPTY, type: 'choice', choices: [{ text: 'Jupiter', isCorrect: true }, { text: 'Mars', isCorrect: false }] },
    true_false: { ...EMPTY, type: 'true_false', isTrue: false },
    numeric: { ...EMPTY, type: 'numeric', numeric: { answer: 9.8, tolerance: 0.1, unit: 'm/s²' } },
    short_answer: { ...EMPTY, type: 'short_answer', acceptedAnswers: ['Atlas', 'The Atlas'] },
    fill_blank: { ...EMPTY, type: 'fill_blank', acceptedAnswers: ['Atlas'] },
    ordering: { ...EMPTY, type: 'ordering', items: ['First', 'Second', 'Third', 'Fourth'] },
    matching: { ...EMPTY, type: 'matching', pairs: [{ left: 'Gek', right: 'Traders' }, { left: 'Korvax', right: 'Scientists' }, { left: 'Vy’keen', right: 'Warriors' }] },
  } satisfies Record<string, QuestionContentFields>;
  type Type = keyof typeof CONTENTS;

  async function withAll() {
    const server = await testServer();
    const { id } = addCategory(server);
    const stored = Object.fromEntries(Object.entries(CONTENTS).map(([type, content]) => [type,
      addQuestion(server, id, { prompt: type === 'fill_blank' ? 'The ___ guides you.' : `A ${type} question`, ...content })])) as Record<Type, Question>;
    return { server, id, stored };
  }

  it('is stored as it was written', async () => {
    const { server, stored } = await withAll();
    for (const [type, content] of Object.entries(CONTENTS)) assert.deepEqual(contentOf(getQuestion(server.context.db, stored[type as Type].id)!), content);
  });

  it('is drawn without its answer, and items to order never in the right order', async () => {
    const { server, id, stored } = await withAll();
    const quiz = publicQuiz(server.context, id, 'all');
    const of = (type: Type) => quiz.questions.find((question) => question.type === type)!;
    for (const secret of ['orrect', 'pairKey', 'Atlas"', '9.8', 'tolerance', 'isTrue']) assert.ok(!JSON.stringify(quiz).includes(secret), secret);
    assert.deepEqual(of('true_false').choices.map((choice) => choice.text), ['True', 'False']);
    assert.deepEqual([of('numeric').unit, of('numeric').choices, of('short_answer').choices, of('fill_blank').choices], ['m/s²', [], [], []]);
    assert.deepEqual(sorted(of('matching').matches.map((item) => item.text)), ['Scientists', 'Traders', 'Warriors']);
    const inOrder = stored.ordering.choices.map((item) => item.id);
    // The first source of "random" numbers would leave everything in its place.
    for (const random of [() => 0.999999, ...Array.from({ length: 50 }, () => Math.random)]) {
      const items = publicQuiz(server.context, id, 'all', random).questions.find((question) => question.type === 'ordering')!.choices.map((item) => item.id);
      assert.notDeepEqual(items, inOrder);
      assert.deepEqual(sorted(items), sorted(inOrder));
    }
  });

  it('is checked by its own rules', async () => {
    const { server, id, stored } = await withAll();
    const { token } = publicQuiz(server.context, id, 'all').attempt;
    const result = async (type: Type, answer: PlayerAnswer) => (await check(server, token, stored[type].id, answer)).json();
    const [isTrue, isFalse] = stored.true_false.choices.map((choice) => choice.id);
    assert.deepEqual([(await result('true_false', { choiceIds: [isFalse] })).correct, (await result('true_false', { choiceIds: [isTrue] })).correct], [true, false]);
    assert.equal((await result('numeric', { number: 9.75 })).correct, true);
    const far = await result('numeric', { number: 10 });
    assert.deepEqual([far.correct, far.correctNumber, far.tolerance], [false, 9.8, 0.1]);
    assert.equal((await result('short_answer', { text: ' the atlas ' })).correct, true);
    assert.deepEqual((await result('fill_blank', { text: 'Gek' })).acceptedAnswers, ['Atlas']);
    const order = stored.ordering.choices.map((item) => item.id);
    assert.equal((await result('ordering', { order })).correct, true);
    const reversed = await result('ordering', { order: [...order].reverse() });
    assert.deepEqual([reversed.correct, reversed.correctOrder], [false, order]);
    const pairs = stored.matching.choices.map((left) => ({ leftId: left.id, rightId: stored.matching.matches.find((right) => right.pairKey === left.pairKey)!.id }));
    assert.equal((await result('matching', { pairs })).correct, true);
    const swapped = await result('matching', { pairs: [{ ...pairs[0], rightId: pairs[1].rightId }, { ...pairs[1], rightId: pairs[0].rightId }, pairs[2]] });
    assert.deepEqual([swapped.correct, swapped.correctPairs], [false, pairs]);
  });

  it('refuses the answer of another type, and items it does not have', async () => {
    const { server, id, stored } = await withAll();
    const { token } = publicQuiz(server.context, id, 'all').attempt;
    const other = randomUUID();
    for (const [type, answer, field] of [
      ['numeric', { text: '9.8' }, 'text'], ['short_answer', { number: 1 }, 'number'], ['ordering', { order: [other, other, other, other] }, 'order'],
      ['matching', { pairs: [{ leftId: other, rightId: other }] }, 'pairs'], ['choice', { choiceIds: [other] }, 'choiceIds'],
      ['choice', { choiceIds: [stored.choice.choices[0].id, stored.choice.choices[0].id] }, 'choiceIds'],
    ] as const) {
      const response = await check(server, token, stored[type].id, answer);
      assert.deepEqual([response.statusCode, response.json().error, response.json().fields?.[0].field], [400, 'validation_failed', `answer.${field}`]);
    }
    for (const answer of [{ number: 'many' }, { order: 'a' }, { pairs: [{ leftId: 'a' }] }, { colour: 'red' }]) {
      assert.equal((await check(server, token, stored.numeric.id, answer)).statusCode, 400, JSON.stringify(answer));
    }
  });
});

it('the image of a question is public once the question is approved', async () => {
  const server = await testServer('site:\n  publicUrl: https://trivia.example.org\n');
  const { context, app } = server;
  const cookies: Record<string, string> = {};
  for (const [username, role] of [['writer', 'Editor'], ['other', 'Editor'], ['mod', 'Moderator']] as const) {
    await createMember(server, { username, displayName: username, role });
    cookies[username] = await memberCookie(server, username);
  }
  const body = multipart({}, [{ name: 'file', fileName: 'planet.png', contentType: 'image/png', data: PNG }]);
  const uploaded = await app.inject({ method: 'POST', url: '/api/member/uploads', payload: body.payload, headers: { ...body.headers, ...CSRF, cookie: cookies.writer } });
  assert.equal(uploaded.statusCode, 201, uploaded.body);
  const { id: imageId, extension } = context.db.prepare('SELECT id, extension FROM uploads').get() as { id: string; extension: string };
  const writer = (context.db.prepare("SELECT id FROM members WHERE username = 'writer'").get() as { id: string }).id;

  const category = addCategory(server);
  const question = addQuestion(server, category.id, { status: 'pending', createdBy: writer });
  asOperationOwner(() => {
    context.db.prepare("UPDATE questions SET image_id = ?, image_alt = 'A planet' WHERE id = ?").run(imageId, question.id);
    recordImageUses(context.db, { targetType: QUESTION, targetId: question.id }, [imageId]);
  });
  const url = `/uploads/${imageId}.${extension}`;
  const status = async (cookie?: string) => (await app.inject({ url, headers: cookie ? { cookie } : {} })).statusCode;
  assert.deepEqual([await status(), await status(cookies.other), await status(cookies.writer), await status(cookies.mod)], [404, 404, 200, 200]);
  setStatus(server, question.id, 'approved');
  assert.equal(await status(), 200);
  assert.deepEqual(publicQuiz(context, category.id, 'all').questions[0].image, { url, alt: 'A planet' });
});
