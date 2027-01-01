import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { describe, it } from 'node:test';
import { asOperationOwner } from '@agt/core/server/dataWrite';
import { getSecret } from '@agt/core/server/repository/secrets';
import { closedAfterTests } from '@agt/core/testing/server';
import type { Daily, DailyAnswerResult } from '../../src/lib/api';
import { answerDaily, checkDailyAnswer, drawDaily, todaysChallenge } from '../daily';
import { DAILY_KEY_NAME, ensureKeys } from '../keys';
import { getQuestion } from '../repository/questions';
import { CSRF, addCategory, addQuestion, createMember, createTestServer, memberCookie } from './helpers';
import type { TestServer } from './helpers';

const testServer = closedAfterTests((config: string = '') => createTestServer({ config }));
const THREE = 'daily:\n  questionCount: 3\n';
const NOON = new Date('2031-03-10T12:00:00.000Z');
const TOMORROW = new Date('2031-03-11T00:00:00.000Z');
const DAY = '2031-03-10';

/** A server whose archive has a category with many questions and one with two. */
async function archive(config = THREE) {
  const server = await testServer(config);
  const large = addCategory(server);
  const small = addCategory(server, { shortName: 'bio', name: 'Biology' });
  const questions = Array.from({ length: 12 }, (_, index) => addQuestion(server, large.id, { prompt: `Space ${index}?` }));
  const few = [1, 2].map((index) => addQuestion(server, small.id, { prompt: `Life ${index}?` }));
  return { server, large, small, questions, few };
}
const pick = ({ context }: TestServer, id: string, right: boolean) =>
  ({ choiceIds: getQuestion(context.db, id)!.choices.filter(({ isCorrect }) => isCorrect === right).map((choice) => choice.id) });
async function member(server: TestServer, username = 'player1') {
  const { id } = await createMember(server, { username, displayName: username, role: 'Player' });
  return { id, cookie: await memberCookie(server, username) };
}
const answer = (server: TestServer, memberId: string, questionId: string, right: boolean, now = NOON, day = DAY) =>
  asOperationOwner(() => answerDaily(server.context, memberId, { day, questionId, answer: pick(server, questionId, right) }, now));
const code = (expected: string) => (error: { code?: string }) => error.code === expected;
const count = ({ context }: TestServer, table: string) => context.db.prepare(`SELECT count(*) FROM ${table}`).pluck().get();

describe('the questions of a day', () => {
  it('are the same all day, others the next, from every category in turn', async () => {
    const { server, small } = await archive();
    const drawn = drawDaily(server.context, DAY);
    assert.equal(new Set(drawn).size, 3);
    assert.deepEqual(drawDaily(server.context, DAY), drawn);
    const days = Array.from({ length: 10 }, (_, index) => drawDaily(server.context, `2031-04-${10 + index}`));
    assert.ok(new Set(days.map((ids) => ids.join())).size > 5);
    for (const ids of days) {
      const ofSmall = ids.filter((id) => getQuestion(server.context.db, id)!.categoryId === small.id).length;
      assert.ok(ofSmall === 1 || ofSmall === 2, `${ofSmall} of the small category`);
    }
  });

  it('depend on a key that the database keeps', async () => {
    const { server } = await archive();
    const { db } = server.context;
    const key = getSecret(db, DAILY_KEY_NAME);
    asOperationOwner(() => ensureKeys(db));
    assert.equal(getSecret(db, DAILY_KEY_NAME), key);
    const days = Array.from({ length: 5 }, (_, index) => `2031-05-0${index + 1}`);
    const before = days.map((day) => drawDaily(server.context, day));
    db.prepare('DELETE FROM app_secrets WHERE name = ?').run(DAILY_KEY_NAME);
    asOperationOwner(() => ensureKeys(db));
    assert.notDeepEqual(days.map((day) => drawDaily(server.context, day)), before);
  });

  it('are approved ones of the categories that the challenge includes', async () => {
    const { server, large, few } = await archive();
    addQuestion(server, large.id, { prompt: 'Hidden?', status: 'pending' });
    server.context.db.prepare('UPDATE categories SET daily = 0 WHERE id = ?').run(large.id);
    assert.deepEqual(drawDaily(server.context, DAY).sort(), few.map(({ id }) => id).sort());
  });
});

describe('a visitor', () => {
  it('gets the questions without their answers, and a check that keeps nothing', async () => {
    const { server } = await archive();
    const response = await server.app.inject('/api/daily');
    const daily = response.json() as Daily;
    assert.equal(response.statusCode, 200);
    assert.ok(!response.body.includes('orrect'));
    assert.deepEqual([daily.questions.length, daily.attempt, daily.streak], [3, null, null]);
    assert.ok(Date.parse(daily.nextDayAt) > Date.now());
    const [{ id, category }] = daily.questions;
    assert.ok(['space', 'bio'].includes(category.shortName));

    const send = (payload: object, headers: Record<string, string> = CSRF) => server.app.inject({ method: 'POST', url: '/api/daily/check', headers, payload });
    const body = { day: daily.day, questionId: id, answer: pick(server, id, true) };
    assert.equal((await send(body, {})).statusCode, 403);
    const checked = await send(body);
    assert.deepEqual([checked.statusCode, checked.json().correct], [200, true]);
    assert.equal((await send({ ...body, answer: pick(server, id, false) })).json().correct, false, 'again, and nobody minds');
    assert.deepEqual([(await send({ ...body, answer: { number: 1 } })).statusCode, (await send({ ...body, questionId: randomUUID() })).statusCode], [400, 404]);
    assert.equal((await send({ ...body, day: '2020-01-01' })).json().error, 'daily_day_over');
    assert.deepEqual([count(server, 'daily_attempts'), count(server, 'daily_answers')], [0, 0]);
  });

  it('can check no question that is not part of today', async () => {
    const { server, questions } = await archive();
    const drawn = drawDaily(server.context, DAY);
    const other = questions.find(({ id }) => !drawn.includes(id))!;
    const check = (questionId: string, now = NOON) => checkDailyAnswer(server.context, { day: DAY, questionId, answer: pick(server, questionId.toLowerCase(), true) }, now);
    assert.equal(check(drawn[0].toUpperCase()).correct, true);
    assert.throws(() => check(other.id), code('not_found'));
    assert.throws(() => check(drawn[0], TOMORROW), code('daily_day_over'));
  });
});

describe('a member', () => {
  it('has one attempt, from the first answer on, and each answer is final', async () => {
    const { server } = await archive();
    const { id } = await member(server);
    const drawn = drawDaily(server.context, DAY);
    assert.deepEqual(todaysChallenge(server.context, id, NOON).attempt, null);
    assert.throws(() => answerDaily(server.context, id, { day: DAY, questionId: drawn[0], answer: { number: 1 } }, NOON), code('validation_failed'));
    assert.equal(count(server, 'daily_attempts'), 0, 'an answer that is none begins nothing');

    const first = answer(server, id, drawn[1], true);
    assert.deepEqual([first.check.correct, first.attempt.finished, first.streak], [true, false, { current: 0, best: 0 }]);
    assert.throws(() => answer(server, id, drawn[1], false), code('daily_answered'));
    const open = todaysChallenge(server.context, id, NOON);
    assert.deepEqual(open.questions.map((question) => question.id), [drawn[0], drawn[2]]);
    assert.deepEqual(open.attempt!.answers.map(({ status }) => status), ['pending', 'answered', 'pending']);

    answer(server, id, drawn[0], false);
    const last = answer(server, id, drawn[2], true);
    assert.deepEqual([last.attempt.finished, last.streak], [true, { current: 1, best: 1 }]);
    assert.deepEqual(last.attempt.answers.map(({ correct }) => correct), [false, true, true]);
    assert.deepEqual(server.context.db.prepare('SELECT correct_count, counted_count FROM daily_attempts').get(), { correct_count: 2, counted_count: 3 });
  });

  it('keeps the questions that the attempt began with', async () => {
    const { server, large, small } = await archive();
    const { id } = await member(server);
    const drawn = drawDaily(server.context, DAY);
    answer(server, id, drawn[0], true);
    server.context.db.prepare('UPDATE categories SET daily = 0 WHERE id IN (?, ?)').run(large.id, small.id);
    assert.deepEqual(todaysChallenge(server.context, null, NOON).questions, []);
    assert.deepEqual(todaysChallenge(server.context, id, NOON).questions.map((question) => question.id), drawn.slice(1));
    answer(server, id, drawn[1], true);
    server.context.db.prepare(`UPDATE questions SET status = 'pending' WHERE id = ?`).run(drawn[2]);
    assert.deepEqual(todaysChallenge(server.context, id, NOON).questions, []);
    assert.throws(() => answer(server, id, drawn[2], true), code('not_found'));
  });

  it('starts anew at midnight UTC, and builds a streak', async () => {
    const { server } = await archive();
    const { id } = await member(server);
    for (const [day, now] of [[DAY, NOON], ['2031-03-11', TOMORROW]] as const) {
      for (const question of drawDaily(server.context, day)) answer(server, id, question, false, now, day);
    }
    assert.deepEqual(todaysChallenge(server.context, id, TOMORROW).streak, { current: 2, best: 2 });
    assert.deepEqual(todaysChallenge(server.context, id, new Date('2031-03-12T23:00:00Z')).streak, { current: 2, best: 2 });
    assert.deepEqual(todaysChallenge(server.context, id, new Date('2031-03-13T00:00:00Z')).streak, { current: 0, best: 2 });
    assert.throws(() => answer(server, id, drawDaily(server.context, DAY)[0], true, TOMORROW), code('daily_day_over'));
  });

  it('answers through the API, which needs a session and the header, and audits no answer', async () => {
    const { server } = await archive();
    const { cookie } = await member(server);
    const other = await member(server, 'player2');
    const { day, questions: [{ id }] } = (await server.app.inject({ url: '/api/daily', headers: { cookie } })).json() as Daily;
    const payload = { day, questionId: id, answer: pick(server, id, true) };
    const send = (headers: Record<string, string>) => server.app.inject({ method: 'POST', url: '/api/member/daily/answers', headers, payload });
    assert.deepEqual([(await send(CSRF)).statusCode, (await send({ cookie })).statusCode], [401, 403]);
    const response = await send({ ...CSRF, cookie });
    const result = response.json() as DailyAnswerResult;
    assert.deepEqual([response.statusCode, result.check.correct, result.attempt.answers.length], [200, true, 3]);
    assert.ok(!('attemptId' in result));
    assert.equal((await send({ ...CSRF, cookie })).json().error, 'daily_answered');
    assert.equal(((await server.app.inject({ url: '/api/daily', headers: { cookie: other.cookie } })).json() as Daily).attempt, null, 'another member has not begun');
    const entries = JSON.stringify(server.context.logs.db.prepare(`SELECT * FROM audit_log WHERE target_type = 'daily_attempt'`).all());
    assert.ok(entries.includes(day));
    for (const secret of [id, payload.answer.choiceIds[0]]) assert.ok(!entries.includes(secret));
  });
});

it('can be turned off', async () => {
  const { server } = await archive('daily:\n  enabled: false\n');
  assert.deepEqual([(await server.app.inject('/api/daily')).json().error, (await server.app.inject('/api/home')).json().daily], ['daily_closed', null]);
});
