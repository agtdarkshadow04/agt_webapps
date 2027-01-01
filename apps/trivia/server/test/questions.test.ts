import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { asOperationOwner } from '@agt/core/server/dataWrite';
import { closedAfterTests } from '@agt/core/testing/server';
import type { MemberRole } from '@agt/core/lib/members';
import { dayOf } from '../../src/lib/daily';
import type { ManagedQuestionDetails, QuestionInput } from '../../src/lib/questions';
import { answerDaily, todaysChallenge } from '../daily';
import { getQuestion } from '../repository/questions';
import { CSRF, PNG, addCategory, addQuestion, createMember, createTestServer, memberCookie, multipart } from './helpers';
import type { TestServer } from './helpers';

const testServer = closedAfterTests((config: string = '') => createTestServer({ config }));
const URL = '/api/member/questions';

async function newsroom(config?: string) {
  const server = await testServer(config);
  const category = addCategory(server);
  const people = {} as Record<'writer' | 'other' | 'moderator' | 'player', { id: string; cookie: string }>;
  for (const [username, role] of [['writer', 'Editor'], ['other', 'Editor'], ['moderator', 'Moderator'], ['player', 'Player']] as [keyof typeof people, MemberRole][]) {
    const { id } = await createMember(server, { username, displayName: `The ${username}`, role });
    people[username] = { id, cookie: await memberCookie(server, username) };
  }
  return { server, category, ...people };
}
const input = (categoryId: string, more: Partial<QuestionInput> = {}): QuestionInput => ({
  categoryId, prompt: 'Which one?', type: 'choice', choices: [{ text: 'A', isCorrect: true }, { text: 'B', isCorrect: false }], isTrue: null, numeric: null,
  acceptedAnswers: [], items: [], pairs: [], explanation: 'Because.', sourceUrl: '', imageId: null, imageAlt: '', ...more,
});
type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';
const send = (server: TestServer, { cookie }: { cookie: string }, method: Method, path = '', payload?: object) =>
  server.app.inject({ method, url: `${URL}${path}`, headers: { cookie, ...CSRF }, ...(payload && { payload }) });
async function create(server: TestServer, who: { cookie: string }, body: QuestionInput): Promise<ManagedQuestionDetails> {
  const response = await send(server, who, 'POST', '', body);
  assert.equal(response.statusCode, 201, response.body);
  return response.json().question;
}
const step = (server: TestServer, who: { cookie: string }, { id, version }: { id: string; version: number }, name: string, note?: string) =>
  send(server, who, 'POST', `/${id}/${name}`, { version, ...(note !== undefined && { note }) });
/** `inject()` answers before the audit entry of the response is written. */
const audit = ({ context }: TestServer) => context.logs.listAudit({}, 50).items.filter(({ targetType }) => targetType === 'question');

describe('writing and review', () => {
  it('goes from a draft through a rejection to the game and back, with its history', async () => {
    const { server, category, writer, moderator } = await newsroom();
    let question = await create(server, writer, input(category.id));
    assert.deepEqual([question.status, question.authorCredit, question.createdBy, question.actions], ['draft', 'The writer', 'The writer', ['edit', 'submit', 'delete']]);
    const go = async (who: { cookie: string }, name: string, note?: string) => {
      const response = await step(server, who, question, name, note);
      assert.equal(response.statusCode, 200, response.body);
      question = response.json().question;
    };
    await go(writer, 'submit');
    assert.deepEqual((await send(server, moderator, 'GET', '/counts')).json(), { rejected: 0, pending: 1 });
    const empty = await step(server, moderator, question, 'reject', '  ');
    assert.deepEqual([empty.statusCode, empty.json().fields[0].field], [400, 'note']);
    await go(moderator, 'reject', 'Which one of what?');
    assert.deepEqual([question.status, question.reviewNote], ['rejected', 'Which one of what?']);
    assert.deepEqual((await send(server, writer, 'GET', '/counts')).json(), { rejected: 1, pending: null });

    const edited = await send(server, writer, 'PUT', `/${question.id}`, { version: question.version, ...input(category.id, { prompt: 'Which ship?' }) });
    question = edited.json().question;
    assert.deepEqual([question.status, question.reviewNote, question.prompt], ['draft', 'Which one of what?', 'Which ship?'], 'the note stays until it is approved');
    await go(writer, 'submit');
    await go(moderator, 'approve');
    assert.equal(question.reviewNote, '');
    assert.equal(getQuestion(server.context.db, question.id)!.approvedBy, moderator.id);
    await go(moderator, 'unpublish');
    assert.deepEqual([question.status, question.approvedAt], ['draft', null]);
    assert.deepEqual(question.events.map(({ action, actorName }) => `${action} ${actorName}`), [
      'created The writer', 'submitted The writer', 'rejected The moderator', 'submitted The writer', 'approved The moderator', 'unpublished The moderator',
    ]);
    const log = JSON.stringify(audit(server));
    assert.match(log, /"changed":\["prompt"\]/);
    assert.doesNotMatch(log, /Which|of what/, 'no texts and no notes');
  });

  it('is for Editors with their own questions, and for Moderators with all', async () => {
    const { server, category, writer, other, moderator, player } = await newsroom();
    const question = await create(server, writer, input(category.id));
    const path = `/${question.id}`;
    const body = { version: question.version, ...input(category.id) };
    for (const [who, status] of [[other, 404], [player, 403]] as const) {
      assert.equal((await send(server, who, 'GET', path)).statusCode, status);
      assert.equal((await send(server, who, 'PUT', path, body)).statusCode, status);
      assert.equal((await send(server, who, 'DELETE', `${path}?version=1`)).statusCode, status);
      assert.equal((await step(server, who, question, 'submit')).statusCode, status);
    }
    assert.equal((await send(server, player, 'GET')).statusCode, 403);
    assert.equal((await send(server, player, 'POST', '', input(category.id))).statusCode, 403);
    assert.equal((await server.app.inject({ url: URL })).statusCode, 401);
    assert.equal((await server.app.inject({ method: 'POST', url: URL, headers: { cookie: writer.cookie }, payload: input(category.id) })).statusCode, 403, 'without the CSRF header');

    const pending = (await step(server, writer, question, 'submit')).json().question;
    for (const name of ['approve', 'unpublish', 'submit']) assert.equal((await step(server, writer, pending, name)).statusCode, 403, name);
    assert.equal((await step(server, writer, pending, 'reject', 'x')).statusCode, 403);
    const approved = (await step(server, moderator, pending, 'approve')).json().question;
    assert.equal((await send(server, writer, 'PUT', path, { ...body, version: approved.version })).statusCode, 403, 'an approved question is the Moderators’');
    assert.equal((await send(server, writer, 'DELETE', `${path}?version=${approved.version}`)).statusCode, 403);
    assert.deepEqual((await send(server, writer, 'GET', path)).json().actions, []);

    const changed = (await send(server, moderator, 'PUT', path, { ...body, version: approved.version, authorCredit: 'Someone' })).json().question;
    assert.deepEqual([changed.status, changed.authorCredit, changed.events.at(-1).action], ['approved', 'Someone', 'edited'], 'it stays in the game');
  });

  it('refuses a stale version, and deletes with the history', async () => {
    const { server, category, writer } = await newsroom();
    const question = await create(server, writer, input(category.id));
    await step(server, writer, question, 'submit');
    for (const response of [
      await step(server, writer, question, 'submit'),
      await send(server, writer, 'PUT', `/${question.id}`, { version: 1, ...input(category.id) }),
      await send(server, writer, 'DELETE', `/${question.id}?version=1`),
    ]) assert.deepEqual([response.statusCode, response.json().error], [409, 'conflict']);
    assert.equal((await send(server, writer, 'DELETE', `/${question.id}?version=2`)).statusCode, 204);
    assert.equal((await send(server, writer, 'GET', `/${question.id}`)).statusCode, 404);
    assert.equal(server.context.db.prepare('SELECT count(*) FROM question_events').pluck().get(), 0);
  });

  it('keeps every type as it was sent, and checks what only the server knows', async () => {
    const { server, category, writer, moderator } = await newsroom();
    const types: Partial<QuestionInput>[] = [
      { type: 'true_false', isTrue: false }, { type: 'numeric', numeric: { answer: -9.5, tolerance: 0.5, unit: 'km' } }, { type: 'short_answer', acceptedAnswers: ['Atlas', 'The Eye'] },
      { type: 'fill_blank', prompt: 'The ___ sees.', acceptedAnswers: ['Atlas'] }, { type: 'ordering', items: ['c', 'a', 'b'] },
      { type: 'matching', pairs: [{ left: 'a', right: '1' }, { left: 'b', right: '2' }, { left: 'c', right: '3' }] },
    ];
    for (const more of types) {
      const body = input(category.id, { choices: [], ...more });
      const question = await create(server, writer, body);
      for (const [key, value] of Object.entries(more)) assert.deepEqual(question[key as keyof QuestionInput], value, more.type);
      const first = await send(server, writer, 'PUT', `/${question.id}`, { version: 1, ...input(category.id) });
      assert.deepEqual(first.json().question.choices, input(category.id).choices, `from ${more.type} to choices`);
    }
    const fieldsOf = async (who: { cookie: string }, more: Partial<QuestionInput>) =>
      (await send(server, who, 'POST', '', input(category.id, more))).json().fields?.map(({ field, code }: { field: string; code: string }) => `${field} ${code}`);
    assert.deepEqual(await fieldsOf(writer, { categoryId: '40000000-0000-4000-8000-000000000001' }), ['categoryId not_allowed']);
    assert.deepEqual(await fieldsOf(writer, { authorCredit: 'Me' }), ['authorCredit not_allowed']);
    assert.deepEqual(await fieldsOf(moderator, { authorCredit: null }), undefined);
    const unread = { type: 'numeric', choices: [], numeric: { answer: null, tolerance: 0, unit: '' } } as unknown as QuestionInput;
    assert.deepEqual(await fieldsOf(writer, unread), ['numeric.answer required'], 'nothing is not zero');
    assert.deepEqual(await fieldsOf(writer, { choices: [], prompt: '' }), ['prompt required', 'choices too_few', 'choices correct_choice_required']);
  });

  it('says when the category has the question already, but not whose draft it is', async () => {
    const { server, category, writer, other, moderator } = await newsroom();
    await create(server, writer, input(category.id));
    const noticesOf = async (who: { cookie: string }) => (await send(server, who, 'POST', '', input(category.id, { prompt: 'which ONE?' }))).json().notices.map(({ code }: { code: string }) => code);
    assert.deepEqual(await noticesOf(other), []);
    assert.deepEqual(await noticesOf(moderator), ['duplicate']);
    assert.deepEqual(await noticesOf(writer), ['duplicate']);
  });
});

describe('the list', () => {
  it('searches, filters and pages, with the longest waiting first in the review', async () => {
    const { server, category, writer, other, moderator } = await newsroom();
    const life = addCategory(server, { shortName: 'bio', name: 'Biology' });
    const made: ManagedQuestionDetails[] = [];
    for (const prompt of ['First 100% sure?', 'Second ship?', 'Third ship?']) made.push(await create(server, writer, input(category.id, { prompt })));
    await create(server, other, input(life.id, { prompt: 'Fourth ship?' }));
    const setTime = server.context.db.prepare('UPDATE question_events SET created_at = ? WHERE question_id = ? AND action = \'submitted\'');
    for (const [index, at] of [[2, '2031-01-01T00:00:00.000Z'], [0, '2031-01-02T00:00:00.000Z'], [1, '2031-01-02T00:00:00.000Z']] as const) {
      await step(server, writer, made[index], 'submit');
      setTime.run(at, made[index].id);
    }
    const prompts = async (who: { cookie: string }, query: string) => {
      const { items, total } = (await send(server, who, 'GET', `?${query}`)).json();
      assert.equal(items.length, total);
      return items.map(({ prompt }: { prompt: string }) => prompt).sort();
    };
    assert.deepEqual(await prompts(moderator, 'q=ship'), ['Fourth ship?', 'Second ship?', 'Third ship?']);
    assert.deepEqual(await prompts(writer, 'q=SHIP%20sec'), ['Second ship?']);
    assert.deepEqual(await prompts(moderator, 'q=0%25'), ['First 100% sure?'], 'a percent sign is a character like any other');
    assert.deepEqual(await prompts(other, ''), ['Fourth ship?']);
    assert.deepEqual(await prompts(moderator, `categoryId=${life.id}`), ['Fourth ship?']);
    assert.deepEqual(await prompts(moderator, 'author=me'), []);
    assert.equal((await send(server, moderator, 'GET', '?status=x')).statusCode, 400);

    for (const [query, expected] of [['status=pending', 3], ['q=', 4]] as const) {
      const seen: string[] = [];
      let cursor = '';
      do {
        const page = (await send(server, moderator, 'GET', `?${query}&limit=1${cursor && `&cursor=${encodeURIComponent(cursor)}`}`)).json();
        assert.equal(page.total, expected);
        seen.push(...page.items.map(({ prompt }: { prompt: string }) => prompt));
        cursor = page.nextCursor ?? '';
      } while (cursor);
      assert.equal(new Set(seen).size, expected, 'each of them once');
      if (query === 'status=pending') assert.equal(seen[0], 'Third ship?');
    }
  });
});

describe('a question that leaves the game', () => {
  it('no longer counts in a Daily Challenge that members have begun', async () => {
    for (const how of ['unpublish', 'delete'] as const) {
      const { server, category, moderator, player } = await newsroom('daily:\n  questionCount: 3\n');
      for (let index = 0; index < 3; index += 1) addQuestion(server, category.id, { prompt: `Number ${index}?` });
      const now = new Date();
      const questions = todaysChallenge(server.context, null, now).questions;
      const pick = (id: string) => ({ choiceIds: getQuestion(server.context.db, id)!.choices.filter(({ isCorrect }) => isCorrect).map((choice) => choice.id) });
      for (const { id } of questions.slice(0, 2)) asOperationOwner(() => answerDaily(server.context, player.id, { day: dayOf(now), questionId: id, answer: pick(id) }, now));
      const path = `/${questions[2].id}`;
      const gone = how === 'delete' ? await send(server, moderator, 'DELETE', `${path}?version=1`) : await send(server, moderator, 'POST', `${path}/unpublish`, { version: 1 });
      assert.ok(gone.statusCode < 300, gone.body);
      assert.deepEqual(server.context.db.prepare('SELECT correct_count, counted_count, finished_at IS NOT NULL AS done FROM daily_attempts').get(), { correct_count: 2, counted_count: 2, done: 1 }, how);
    }
  });
});

describe('the image of a question', () => {
  it('is its writer’s upload, and everyone sees it once the question is approved', async () => {
    const { server, category, writer, other, moderator } = await newsroom();
    const upload = async ({ cookie }: { cookie: string }) => {
      const { payload, headers } = multipart({}, [{ name: 'file', fileName: 'ship.png', contentType: 'image/png', data: PNG }]);
      const response = await server.app.inject({ method: 'POST', url: '/api/member/uploads', headers: { cookie, ...CSRF, ...headers }, payload });
      assert.equal(response.statusCode, 201, response.body);
      return response.json() as { id: string; url: string };
    };
    const image = await upload(writer);
    const stolen = await send(server, other, 'POST', '', input(category.id, { imageId: image.id, imageAlt: 'A ship' }));
    assert.deepEqual([stolen.statusCode, stolen.json().fields[0].field], [400, 'imageId']);

    const question = await create(server, writer, input(category.id, { imageId: image.id, imageAlt: 'A ship' }));
    assert.equal(question.imageUrl, image.url);
    const see = (who?: { cookie: string }) => server.app.inject({ url: image.url, headers: who ? { cookie: who.cookie } : {} }).then(({ statusCode }) => statusCode);
    assert.deepEqual([await see(), await see(other), await see(writer), await see(moderator)], [404, 404, 200, 200]);
    const kept = await send(server, moderator, 'PUT', `/${question.id}`, { version: 1, ...input(category.id, { imageId: image.id, imageAlt: 'A red ship' }) });
    assert.equal(kept.json().question?.imageAlt, 'A red ship', 'a Moderator keeps the image that is there');
    const pending = (await step(server, writer, kept.json().question, 'submit')).json().question;
    const approved = (await step(server, moderator, pending, 'approve')).json().question;
    assert.equal(await see(), 200);
    await send(server, moderator, 'PUT', `/${question.id}`, { version: approved.version, ...input(category.id) });
    assert.equal(await see(), 404, 'no longer shown');
    assert.equal(server.context.db.prepare('SELECT count(*) FROM upload_uses').pluck().get(), 0);
  });
});
