import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { closedAfterTests } from '@agt/core/testing/server';
import type { PublicQuiz } from '../../src/lib/api';
import { ATTEMPT_TTL_MS } from '../attempts';
import { getQuestion } from '../repository/questions';
import { saveResult } from '../results';
import { CSRF, addCategory, addQuestion, createMember, createTestServer, memberCookie } from './helpers';
import type { TestServer } from './helpers';

const testServer = closedAfterTests(() => createTestServer());

async function game() {
  const server = await testServer();
  const category = addCategory(server);
  const questions = ['One?', 'Two?', 'Three?'].map((prompt) => addQuestion(server, category.id, { prompt }));
  return { server, category, questions, ...await player(server, 'player1') };
}
async function player(server: TestServer, username: string) {
  const { id } = await createMember(server, { username, displayName: username, role: 'Player' });
  return { memberId: id, cookie: await memberCookie(server, username) };
}
/** Draws a quiz and answers its first `right` questions correctly. */
async function play({ app, context }: TestServer, categoryId: string, right: number) {
  const quiz = (await app.inject(`/api/categories/${categoryId}/quiz?length=all`)).json() as PublicQuiz;
  const answers = quiz.questions.map(({ id }, index) => ({
    questionId: id, answer: { choiceIds: getQuestion(context.db, id)!.choices.filter(({ isCorrect }) => isCorrect === index < right).map((choice) => choice.id) },
  }));
  return { attemptToken: quiz.attempt.token, answers };
}
const save = ({ app }: TestServer, cookie: string, payload: object) => app.inject({ method: 'POST', url: '/api/member/results', headers: { ...CSRF, cookie }, payload });
const get = async ({ app }: TestServer, cookie: string, url: string) => (await app.inject({ url, headers: { cookie } })).json();

describe('saving a result', () => {
  it('is graded by the server, and kept once however often it is sent', async () => {
    const { server, category, cookie } = await game();
    const quiz = await play(server, category.id, 2);
    const response = await save(server, cookie, quiz);
    const { result, skipped, notices } = response.json();
    assert.deepEqual([response.statusCode, skipped, notices], [201, 0, []]);
    assert.deepEqual({ ...result, id: '', finishedAt: '' }, { id: '', categoryId: category.id, categoryName: 'Space', length: 'all', score: 2, total: 3, percent: 67, finishedAt: '' });
    const again = await save(server, cookie, quiz);
    assert.deepEqual([again.statusCode, again.json().result], [200, result]);
    assert.equal((await get(server, cookie, '/api/member/results')).items.length, 1);
    const other = await player(server, 'player2');
    assert.equal((await save(server, other.cookie, quiz)).json().error, 'conflict');

    const entries = JSON.stringify(server.context.logs.db.prepare(`SELECT * FROM audit_log WHERE target_type = 'result'`).all());
    assert.ok(entries.includes(result.id));
    for (const { questionId, answer } of quiz.answers) for (const secret of [questionId, ...answer.choiceIds]) assert.ok(!entries.includes(secret));
  });

  it('takes only the quiz that was drawn, for a day', async () => {
    const { server, category, cookie, memberId } = await game();
    const quiz = await play(server, category.id, 3);
    const [first, second, third] = quiz.answers;
    for (const answers of [[first, second], [first, first, second], [second, first, third], []]) {
      const response = await save(server, cookie, { ...quiz, answers });
      assert.deepEqual([response.statusCode, response.json().params], [400, { reason: 'mismatch' }]);
    }
    assert.equal((await save(server, cookie, { ...quiz, attemptToken: `${quiz.attemptToken}x` })).json().error, 'attempt_invalid');
    assert.equal((await save(server, cookie, { ...quiz, answers: [first, second, { ...third, answer: { number: 1 } }] })).statusCode, 400);
    assert.throws(() => saveResult(server.context, memberId, quiz, new Date(Date.now() + ATTEMPT_TTL_MS + 1000)), { code: 'attempt_invalid' });
    assert.equal((await get(server, cookie, '/api/member/results')).items.length, 0);
  });

  it('leaves out what was withdrawn meanwhile', async () => {
    const { server, category, cookie } = await game();
    const quiz = await play(server, category.id, 3);
    const withdraw = (id: string) => server.context.db.prepare(`UPDATE questions SET status = 'pending' WHERE id = ?`).run(id);
    const later = await play(server, category.id, 3);
    withdraw(quiz.answers[0].questionId);
    const { result, skipped } = (await save(server, cookie, quiz)).json();
    assert.deepEqual([result.score, result.total, skipped], [2, 2, 1]);
    for (const { questionId } of quiz.answers) withdraw(questionId);
    assert.deepEqual([(await save(server, cookie, later)).json().error, (await save(server, cookie, quiz)).statusCode], ['nothing_to_save', 200]);
  });
});

describe('the history', () => {
  it('is the member’s own, comes in pages, and has the numbers of each category', async () => {
    const { server, category, cookie } = await game();
    const other = await player(server, 'player2');
    const bio = addCategory(server, { shortName: 'bio', name: 'Biology' });
    addQuestion(server, bio.id);
    for (const right of [0, 1, 3]) await save(server, cookie, await play(server, category.id, right));
    await save(server, cookie, await play(server, bio.id, 1));
    // In the same instant: the order must still be fixed.
    server.context.db.prepare(`UPDATE quiz_results SET finished_at = '2031-01-01T00:00:00.000Z' WHERE category_id = ?`).run(category.id);
    const all = (await get(server, cookie, '/api/member/results')).items;
    assert.equal(all.length, 4);
    const paged = [];
    for (let cursor: string | null = ''; cursor !== null;) {
      const page: { items: unknown[]; nextCursor: string | null } = await get(server, cookie, `/api/member/results?limit=1${cursor && `&cursor=${cursor}`}`);
      paged.push(...page.items);
      cursor = page.nextCursor;
    }
    assert.deepEqual(paged, all);
    assert.equal((await get(server, cookie, `/api/member/results?categoryId=${bio.id.toUpperCase()}`)).items.length, 1);

    const { categories, dailyStreak } = await get(server, cookie, '/api/member/stats');
    const space = categories.find(({ shortName }: { shortName: string }) => shortName === 'space');
    assert.deepEqual([space.plays, space.bestPercent, space.averagePercent, [...space.recentPercents].sort()], [3, 100, 44, [0, 100, 33]]);
    assert.deepEqual(dailyStreak, { current: 0, best: 0 });
    assert.deepEqual([(await get(server, other.cookie, '/api/member/results')).items, (await get(server, other.cookie, '/api/member/stats')).categories], [[], []]);
  });

  it('is deleted only for the member who asks', async () => {
    const { server, category, cookie } = await game();
    const other = await player(server, 'player2');
    for (const who of [cookie, other.cookie]) await save(server, who, await play(server, category.id, 1));
    const clear = (headers: Record<string, string>) => server.app.inject({ method: 'DELETE', url: '/api/member/results', headers });
    assert.deepEqual([(await clear(CSRF)).statusCode, (await clear({ cookie })).statusCode, (await clear({ ...CSRF, cookie })).statusCode], [401, 403, 204]);
    assert.equal((await get(server, cookie, '/api/member/results')).items.length, 0);
    assert.equal((await get(server, other.cookie, '/api/member/results')).items.length, 1);
    assert.equal(server.context.db.prepare('SELECT count(*) FROM quiz_result_answers').pluck().get(), 3);
  });
});
