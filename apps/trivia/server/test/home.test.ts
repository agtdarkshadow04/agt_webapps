import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { closedAfterTests } from '@agt/core/testing/server';
import { homeContent } from '../homeRoutes';
import { addCategory, addQuestion, createMember, createTestServer, memberCookie } from './helpers';

const testServer = closedAfterTests(() => createTestServer());
const day = (date: number) => new Date(Date.UTC(2031, 2, date, 12));

describe('the home page', () => {
  it('works with an empty archive', async () => {
    const server = await testServer();
    addCategory(server);
    const response = await server.app.inject('/api/home');
    assert.deepEqual([response.statusCode, response.json()], [200, {
      featured: null, archive: { questions: 0, categories: 0, writers: 0 }, recentQuestions: [], daily: { questionCount: 0, attempt: null, streak: null }, board: null,
    }]);
  });

  it('features another category each day, or the one that a Moderator chose', async () => {
    const server = await testServer();
    const [a, b, empty] = ['a', 'b', 'empty'].map((name) => addCategory(server, { shortName: name, name }));
    for (const { id } of [a, b]) addQuestion(server, id);
    const featured = (date: number) => homeContent(server.context, null, day(date)).featured!;
    assert.deepEqual([featured(1).category.id, featured(2).category.id].sort(), [a.id, b.id].sort());
    assert.deepEqual([featured(3), featured(1).chosen], [featured(1), false]);
    const choose = (id: string) => {
      server.context.db.prepare('UPDATE categories SET featured = 0').run();
      server.context.db.prepare('UPDATE categories SET featured = 1 WHERE id = ?').run(id);
    };
    choose(b.id);
    for (const date of [1, 2]) assert.deepEqual([featured(date).category.id, featured(date).chosen], [b.id, true]);
    choose(empty.id);
    assert.equal(featured(1).chosen, false, 'a category without questions cannot be played');
  });

  it('counts what is approved, and shows the newest questions without their answers', async () => {
    const server = await testServer();
    const writer = await createMember(server);
    const { id } = addCategory(server);
    for (let index = 1; index <= 6; index += 1) {
      const question = addQuestion(server, id, { prompt: `Number ${index}?`, ...(index > 4 ? { authorCredit: index === 5 ? 'Ana' : 'ANA' } : { createdBy: writer.id }) });
      server.context.db.prepare('UPDATE questions SET approved_at = ? WHERE id = ?').run(`2031-03-0${index}T00:00:00.000Z`, question.id);
    }
    addQuestion(server, id, { prompt: 'Hidden?', status: 'pending', authorCredit: 'Somebody else' });
    const response = await server.app.inject('/api/home');
    const home = response.json();
    assert.deepEqual(home.archive, { questions: 6, categories: 1, writers: 2 });
    assert.deepEqual(home.recentQuestions.map(({ prompt }: { prompt: string }) => prompt), ['Number 6?', 'Number 5?', 'Number 4?', 'Number 3?', 'Number 2?']);
    for (const secret of ['The right one', 'Hidden', writer.id]) assert.ok(!response.body.includes(secret), secret);
    const cookie = await memberCookie(server, 'editor1');
    assert.deepEqual((await server.app.inject({ url: '/api/home', headers: { cookie } })).json().daily, { questionCount: 5, attempt: null, streak: { current: 0, best: 0 } });
  });
});
