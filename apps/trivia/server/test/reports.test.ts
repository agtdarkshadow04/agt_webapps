import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { closedAfterTests } from '@agt/core/testing/server';
import type { QuestionReport } from '../../src/lib/reports';
import { CSRF, addCategory, addQuestion, createStaff, createTestServer } from './helpers';
import type { TestServer } from './helpers';

const testServer = closedAfterTests(() => createTestServer());

async function game() {
  const server = await testServer();
  const category = addCategory(server);
  return { server, category, question: addQuestion(server, category.id), ...await createStaff(server) };
}
const post = (server: TestServer, who: { cookie: string } | null, url: string, payload: object) =>
  server.app.inject({ method: 'POST', url: `/api/member/${url}`, headers: { ...CSRF, ...(who && { cookie: who.cookie }) }, payload });
const get = async (server: TestServer, { cookie }: { cookie: string }, path: string) =>
  (await server.app.inject({ url: `/api/member/questions${path}`, headers: { cookie } })).json();
const report = (more: object = {}) => ({ reason: 'typo', note: '', answer: '', ...more });
const problems = (response: { json: () => { fields?: { field: string; code: string }[] } }) => response.json().fields?.map(({ field, code }) => `${field} ${code}`);

describe('reports', () => {
  it('come from any member, once for each question, and a Moderator closes them with a note', async () => {
    const { server, question, player, writer, moderator } = await game();
    const url = `questions/${question.id}/reports`;
    assert.equal((await post(server, null, url, report())).statusCode, 401);
    const sent = await post(server, player, url, report({ note: ' “Wich” ' }));
    assert.equal(sent.statusCode, 201, sent.body);
    const again = await post(server, player, url, report());
    assert.deepEqual([again.statusCode, again.json().error], [409, 'report_exists']);
    assert.equal((await post(server, writer, url, report({ reason: 'unclear' }))).statusCode, 201);

    assert.deepEqual(await get(server, moderator, '/counts'), { rejected: 0, pending: 0, reported: 1 });
    assert.equal((await get(server, writer, '/counts')).reported, null);
    const reports: QuestionReport[] = (await get(server, moderator, `/${question.id}`)).reports;
    assert.deepEqual(reports.map(({ reason, note, reportedBy, status }) => [reason, note, reportedBy, status]),
      [['typo', '“Wich”', 'The player', 'open'], ['unclear', '', 'The writer', 'open']]);

    const close = (who: { cookie: string }, { id }: { id: string }, step: string, note = '') => post(server, who, `reports/${id}/${step}`, { note });
    assert.equal((await close(writer, reports[0], 'resolve')).statusCode, 403);
    assert.deepEqual(problems(await close(moderator, reports[0], 'resolve', 'x'.repeat(501))), ['note too_long']);
    const closed = (await close(moderator, reports[0], 'resolve', ' Fixed. ')).json().report as QuestionReport;
    assert.deepEqual([closed.status, closed.resolutionNote, closed.resolvedBy], ['resolved', 'Fixed.', 'The moderator']);
    const twice = await close(moderator, reports[0], 'dismiss');
    assert.deepEqual([twice.statusCode, twice.json().error], [409, 'conflict']);
    assert.equal((await close(moderator, reports[1], 'dismiss')).json().report.status, 'dismissed');
    assert.equal((await get(server, moderator, '/counts')).reported, 0);
    assert.equal((await post(server, player, url, report())).statusCode, 201, 'the next problem');
    assert.deepEqual((await get(server, moderator, `/${question.id}`)).reports.map(({ status }: QuestionReport) => status), ['open', 'dismissed', 'resolved']);

    const audit = JSON.stringify(server.context.logs.listAudit({}, 50).items.filter(({ targetType }) => targetType === 'report'));
    assert.match(audit, /typo/);
    assert.doesNotMatch(audit, /Wich|Fixed/);
  });

  it('name a known reason with what it needs, about a question in the game', async () => {
    const { server, category, question, player } = await game();
    const typed = addQuestion(server, category.id, { prompt: 'Who?', type: 'short_answer', choices: [], acceptedAnswers: ['Atlas'] });
    const draft = addQuestion(server, category.id, { prompt: 'Not yet?', status: 'draft' });
    const answer = async (id: string, more: object) => problems(await post(server, player, `questions/${id}/reports`, report(more)));
    assert.deepEqual(await answer(question.id, { reason: '' }), ['reason required']);
    assert.deepEqual(await answer(question.id, { reason: 'boring' }), ['reason not_allowed']);
    assert.deepEqual(await answer(question.id, { reason: 'other', note: '  ' }), ['note required']);
    assert.deepEqual(await answer(question.id, { note: 'x'.repeat(501) }), ['note too_long']);
    assert.deepEqual(await answer(question.id, { answer: 'x' }), ['answer not_allowed']);
    assert.deepEqual(await answer(question.id, { reason: 'answer_should_count', answer: 'x' }), ['reason not_allowed'], 'nothing was typed');
    assert.deepEqual(await answer(typed.id, { reason: 'answer_should_count' }), ['answer required']);
    assert.deepEqual(await answer(typed.id, { reason: 'answer_should_count', answer: 'The Atlas itself' }), undefined);
    for (const id of [draft.id, '40000000-0000-4000-8000-000000000001', 'x']) assert.equal((await post(server, player, `questions/${id}/reports`, report())).statusCode, 404);
  });

  it('filter the questions, the longest waiting first, for Moderators only', async () => {
    const { server, category, question, writer, player, moderator } = await game();
    const second = addQuestion(server, category.id, { prompt: 'Second?', createdBy: writer.id });
    addQuestion(server, category.id, { prompt: 'Fine?' });
    for (const { id } of [second, question]) await post(server, player, `questions/${id}/reports`, report());
    const setTime = server.context.db.prepare('UPDATE question_reports SET created_at = ? WHERE question_id = ?');
    setTime.run('2031-01-02T00:00:00.000Z', second.id);
    setTime.run('2031-01-01T00:00:00.000Z', question.id);
    const ids = async (who: { cookie: string }) => (await get(server, who, '?reports=open')).items.map(({ id }: { id: string }) => id);
    assert.deepEqual(await ids(moderator), [question.id, second.id]);
    assert.deepEqual(await ids(writer), []);
    assert.deepEqual((await get(server, writer, `/${second.id}`)).reports, [], 'the writer does not see them');
  });
});
