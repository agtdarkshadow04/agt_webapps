import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { describe, it } from 'node:test';
import { asOperationOwner } from '@agt/core/server/dataWrite';
import { closedAfterTests } from '@agt/core/testing/server';
import type { Ranked, RankedStep } from '../../src/lib/api';
import type { PlayerAnswer } from '../../src/lib/questionTypes';
import { myRanked, rankedPage } from '../rankedBoard';
import { answerRanked, endLeftRuns, nextStep, runRankedJob, startRun } from '../rankedRuns';
import { CSRF, addCategory, addQuestion, createMember, createTestServer, memberCookie } from './helpers';
import type { TestServer } from './helpers';

const ON = 'ranked:\n  enabled: true\n  questionsPerRun: 3\n';
const testServer = closedAfterTests((config: string = ON) => createTestServer({ config }));
const START = Date.parse('2031-01-01T00:00:00.000Z');
const at = (ms: number) => new Date(START + ms);
const DAY = 86_400_000;
/** The time for a choice, with what the network may take. */
const STEP = 22_000;
const code = (expected: string) => (error: { code?: string }) => error.code === expected;

/** The right choices of the question with this prompt, or its wrong ones. */
const choices = (db: TestServer['context']['db'], prompt: string, right: boolean): PlayerAnswer => ({
  choiceIds: db.prepare('SELECT question_choices.id FROM question_choices JOIN questions ON questions.id = question_id WHERE prompt = ? AND is_correct = ?').pluck().all(prompt, right ? 1 : 0) as string[],
});

async function archive({ config = ON, questions = 3 } = {}) {
  const server = await testServer(config);
  const category = addCategory(server);
  for (let index = 0; index < questions; index += 1) addQuestion(server, category.id, { prompt: `Space ${index}?` });
  return { server, category };
}

/** A member who plays by a clock that the test moves. */
async function player(server: TestServer, username: string, { shown = true } = {}) {
  const { id } = await createMember(server, { username, displayName: username, role: 'Player' });
  const { context } = server;
  const set = (value: boolean) => context.db.prepare(`INSERT INTO member_preferences (member_id, leaderboard_opt_in, created_at, updated_at) VALUES (?, ?, '', '')
    ON CONFLICT (member_id) DO UPDATE SET leaderboard_opt_in = excluded.leaderboard_opt_in`).run(id, value ? 1 : 0);
  if (shown) set(true);
  const clock = { now: 0 };
  const right = (step: RankedStep, isRight = true): PlayerAnswer => choices(context.db, step.question!.prompt, isRight);
  const self = {
    id, clock, right, show: set,
    start: () => asOperationOwner(() => startRun(context, id, at(clock.now))).id,
    next: (run: string) => asOperationOwner(() => nextStep(context, id, run, at(clock.now))),
    answer: (run: string, position: number, answer: PlayerAnswer) => asOperationOwner(() => answerRanked(context, id, run, position, answer, at(clock.now))),
    mine: () => myRanked(context, id, at(clock.now)),
    /** A whole run with so many right answers, each after `ms`. */
    play(correct: number, ms = 0) {
      clock.now += 1;
      const run = self.start();
      for (let step = self.next(run); step.question; step = self.next(run)) {
        const { position } = step.question;
        clock.now += ms;
        self.answer(run, position, right(step, position < correct));
      }
      return self.next(run).totals!;
    },
  };
  return self;
}

describe('a ranked run over HTTP', () => {
  async function signedIn() {
    const { server } = await archive({ config: `${ON}  cooldownDays: 0\n` });
    await createMember(server, { username: 'player1', role: 'Player' });
    const cookie = await memberCookie(server, 'player1');
    const post = (url: string, payload?: object) => server.app.inject({ method: 'POST', url: `/api/member/ranked/runs${url}`, headers: { ...CSRF, cookie }, ...(payload && { payload }) });
    return { server, cookie, post };
  }

  it('never says what was right, only how many at the end', async () => {
    const { server, post } = await signedIn();
    server.context.db.prepare(`UPDATE questions SET explanation = 'Explained', source_url = 'https://example.org/'`).run();
    const started = await post('');
    assert.equal(started.statusCode, 201);
    const { id } = started.json().run;
    const bodies = [started.body];
    for (let position = 0; position < 3; position += 1) {
      const shown = await post(`/${id}/next`);
      const step = shown.json();
      assert.deepEqual([step.totals, step.question.position, step.question.questionCount, step.question.limitMs], [null, position, 3, 20_000]);
      assert.deepEqual(Object.keys(step.question.choices[0]).sort(), ['id', 'text']);
      const answered = await post(`/${id}/answers`, { position, answer: choices(server.context.db, step.question.prompt, position < 2) });
      assert.deepEqual([answered.statusCode, answered.json()], [200, { late: false }]);
      bodies.push(shown.body, answered.body);
    }
    const ids = server.context.db.prepare('SELECT id FROM questions').pluck().all() as string[];
    for (const body of bodies) {
      assert.doesNotMatch(body, /correct|score|points|explanation|Explained|example\.org/i);
      for (const question of ids) assert.ok(!body.includes(question), 'the ID of a question could be used to look it up');
    }
    const { totals } = (await post(`/${id}/next`)).json();
    assert.deepEqual([totals.correctCount, totals.countedCount, totals.rating, totals.ratingChange], [2, 3, totals.score, null]);
  });

  it('takes only the first answer to the question that is shown', async () => {
    const { server, post } = await signedIn();
    const { id } = (await post('')).json().run;
    const answerFor = (prompt: string, right = true) => choices(server.context.db, prompt, right);
    const send = async (position: number, answer: object) => (await post(`/${id}/answers`, { position, answer })).json();
    assert.equal((await send(0, {})).error, 'question_not_current', 'nothing is shown yet');
    const { question } = (await post(`/${id}/next`)).json();
    const again = (await post(`/${id}/next`)).json().question;
    assert.equal(again.position, 0);
    assert.ok(again.remainingMs <= question.remainingMs, 'its time goes on');
    assert.equal((await send(1, answerFor(question.prompt))).error, 'question_not_current');
    assert.equal((await send(0, { choiceIds: [] })).fields[0].code, 'too_few');
    const other = ['Space 0?', 'Space 1?'].find((prompt) => prompt !== question.prompt)!;
    assert.equal((await send(0, answerFor(other))).fields[0].code, 'not_allowed');
    assert.deepEqual(await send(0, answerFor(question.prompt)), { late: false });
    assert.equal((await send(0, answerFor(question.prompt, false))).error, 'question_not_current');
  });

  it('belongs to its member, and needs one', async () => {
    const { server, cookie, post } = await signedIn();
    const { id } = (await post('')).json().run;
    await createMember(server, { username: 'other', displayName: 'Other', role: 'Player' });
    const headers = { ...CSRF, cookie: await memberCookie(server, 'other') };
    const url = `/api/member/ranked/runs/${id}/next`;
    assert.equal((await server.app.inject({ method: 'POST', url, headers })).statusCode, 404);
    assert.equal((await post('/not-an-id/next')).statusCode, 404);
    assert.equal((await server.app.inject({ method: 'POST', url, headers: CSRF })).statusCode, 401);
    assert.equal((await server.app.inject({ method: 'POST', url, headers: { cookie } })).statusCode, 403);
  });

  it('is in the audit log without its answers', async () => {
    const { server, post } = await signedIn();
    const { id } = (await post('')).json().run;
    const { question } = (await post(`/${id}/next`)).json();
    const answer = choices(server.context.db, question.prompt, true);
    await post(`/${id}/answers`, { position: 0, answer });
    const entries = server.context.logs.listAudit({}, 50).items.filter(({ targetId }) => targetId === id);
    assert.deepEqual(entries.map(({ action }) => action).sort(), ['answerRankedQuestion', 'nextRankedQuestion', 'startRankedRun']);
    assert.ok(!JSON.stringify(entries).includes(answer.choiceIds![0]));
  });
});

describe('the points of a run', () => {
  it('are more for fast answers, and for right ones in a row', async () => {
    const { server } = await archive();
    const ana = await player(server, 'ana');
    const run = ana.start();
    for (const ms of [0, 10_000, 20_000]) {
      const step = ana.next(run);
      ana.clock.now += ms;
      ana.answer(run, step.question!.position, ana.right(step));
    }
    // 150, 125 + 10 and 100 + 20.
    assert.deepEqual(ana.next(run).totals, { score: 405, correctCount: 3, countedCount: 3, averageMs: 10_000, rating: 405, ratingChange: null });
  });

  it('are none for an answer that is late or missing', async () => {
    const { server } = await archive();
    const ana = await player(server, 'ana');
    const run = ana.start();
    ana.answer(run, 0, ana.right(ana.next(run)));
    const second = ana.next(run);
    ana.clock.now += STEP + 1;
    assert.deepEqual(ana.answer(run, 1, ana.right(second)), { late: true });
    ana.next(run);
    ana.clock.now += STEP + 1;
    const { totals } = ana.next(run);
    assert.deepEqual([totals!.score, totals!.correctCount, totals!.countedCount, totals!.averageMs], [150, 1, 3, 0]);
  });

  it('leave out a question that is withdrawn or gets an image', async () => {
    const { server } = await archive({ questions: 3 });
    const { db } = server.context;
    const ana = await player(server, 'ana');
    const run = ana.start();
    const first = ana.next(run);
    db.prepare(`UPDATE questions SET status = 'draft' WHERE prompt = ?`).run(first.question!.prompt);
    assert.deepEqual(ana.answer(run, 0, {}), { late: false });
    const ofSecond = db.prepare('SELECT question_id FROM ranked_answers WHERE run_id = ? AND position = 1').pluck().get(run);
    const upload = randomUUID();
    db.prepare(`INSERT INTO uploads (id, uploader_type, mime_type, extension, size_bytes, width, height, sha256, created_at, updated_at)
      VALUES (?, 'admin', 'image/png', 'png', 1, 1, 1, ?, '', '')`).run(upload, 'a'.repeat(64));
    db.prepare(`UPDATE questions SET image_id = ?, image_alt = 'A moon' WHERE id = ?`).run(upload, ofSecond);
    const third = ana.next(run);
    assert.equal(third.question!.position, 2);
    ana.answer(run, 2, ana.right(third));
    const { totals } = ana.next(run);
    assert.deepEqual([totals!.score, totals!.correctCount, totals!.countedCount], [150, 1, 1]);
  });

  it('come from every type of answer, each with its own time', async () => {
    const server = await testServer();
    const { id } = addCategory(server);
    addQuestion(server, id, { prompt: 'Gravity?', type: 'numeric', choices: [], numeric: { answer: 9.8, tolerance: 0.1, unit: 'm/s²' } });
    addQuestion(server, id, { prompt: 'Guide?', type: 'short_answer', choices: [], acceptedAnswers: ['Atlas'] });
    addQuestion(server, id, { prompt: 'Order?', type: 'ordering', choices: [], items: ['One', 'Two', 'Three'] });
    const ana = await player(server, 'ana');
    const run = ana.start();
    const expected = { 'Gravity?': [30_000, 'number'], 'Guide?': [40_000, 'text'], 'Order?': [40_000, 'order'] } as Record<string, [number, string]>;
    for (let position = 0; position < 3; position += 1) {
      const step = ana.next(run);
      const [limitMs, field] = expected[step.question!.prompt];
      ana.clock.now += limitMs / 2;
      const again = ana.next(run).question!;
      assert.deepEqual([again.limitMs, again.remainingMs], [limitMs, limitMs / 2]);
      assert.throws(() => ana.answer(run, position, {}), (error: { fields?: { field: string }[] }) => error.fields?.[0].field === `answer.${field}`);
      const order = field === 'order' ? server.context.db.prepare(`SELECT question_choices.id FROM question_choices JOIN questions ON questions.id = question_id WHERE prompt = 'Order?' ORDER BY position`).pluck().all() as string[] : [];
      ana.answer(run, position, field === 'number' ? { number: 9.79 } : field === 'text' ? { text: 'atlas' } : { order });
    }
    assert.deepEqual([ana.next(run).totals!.correctCount, ana.next(run).totals!.score], [3, 3 * 125 + 30]);
  });
});

describe('starting a run', () => {
  it('ends the one that is open, which counts', async () => {
    const { server } = await archive({ config: `${ON}  cooldownDays: 0\n` });
    const ana = await player(server, 'ana');
    const open = ana.start();
    const fresh = ana.start();
    const mine = ana.mine();
    assert.equal(mine.activeRunId, fresh);
    assert.deepEqual(mine.history.map(({ id, forfeited, score, countedCount }) => [id, forfeited, score, countedCount]), [[open, true, 0, 3]]);
  });

  it('needs enough questions that the member has not seen lately', async () => {
    const { server, category } = await archive({ questions: 5 });
    const ana = await player(server, 'ana');
    ana.play(3);
    assert.throws(() => ana.start(), code('ranked_cooldown'));
    ana.clock.now += 14 * DAY + 1;
    assert.ok(ana.start());
    server.context.db.prepare('UPDATE categories SET ranked = 0 WHERE id = ?').run(category.id);
    assert.throws(() => ana.start(), code('ranked_too_few'));
  });

  it('is not possible while Ranked mode is off, which is the default', async () => {
    const { server } = await archive({ config: '' });
    const ana = await player(server, 'ana');
    assert.throws(() => ana.start(), code('ranked_closed'));
    const response = await server.app.inject('/api/ranked');
    assert.deepEqual([response.statusCode, response.json().error], [403, 'ranked_closed']);
    assert.equal((await server.app.inject('/api/home')).json().board, null);
    assert.equal((await server.app.inject('/api/settings/public')).json().ranked, false);
  });
});

describe('a run that its member left', () => {
  it('ends once the time of every question is up, and counts', async () => {
    const { server } = await archive();
    const ana = await player(server, 'ana');
    const run = ana.start();
    ana.answer(run, 0, ana.right(ana.next(run)));
    const end = (ms: number) => asOperationOwner(() => endLeftRuns(server.context, at(ms)));
    assert.deepEqual([end(3 * STEP), end(3 * STEP + 1), end(4 * STEP)], [0, 1, 0]);
    ana.clock.now = 4 * STEP;
    assert.deepEqual([ana.mine().runs, ana.mine().activeRunId], [1, null]);
    const { totals } = ana.next(run);
    assert.deepEqual([totals!.score, totals!.countedCount], [150, 3]);
  });

  it('has ended for a member who comes back too late, before the job has run', async () => {
    const { server } = await archive();
    const ana = await player(server, 'ana');
    const run = ana.start();
    ana.clock.now = 3 * STEP + 1;
    assert.equal(ana.next(run).totals!.score, 0);
  });

  it('is deleted with its member', async () => {
    const { server } = await archive();
    const ana = await player(server, 'ana');
    ana.start();
    server.context.db.prepare('DELETE FROM members WHERE id = ?').run(ana.id);
    assert.equal(server.context.db.prepare('SELECT (SELECT count(*) FROM ranked_runs) + (SELECT count(*) FROM ranked_answers)').pluck().get(), 0);
  });
});

describe('the board', () => {
  const FREE = `${ON}  cooldownDays: 0\n  ratingRuns: 3\n  hallOfFameSize: 1\n`;
  const page = (server: TestServer, ms: number, memberId: string | null = null): Ranked => rankedPage(server.context, memberId, at(ms));

  it('ranks by the average of the latest runs, after three of them', async () => {
    const { server } = await archive({ config: FREE });
    const [ana, bob, cy] = [await player(server, 'ana'), await player(server, 'bob'), await player(server, 'cyd')];
    for (const correct of [0, 3, 3, 3]) ana.play(correct);
    for (const correct of [3, 3, 0]) { bob.clock.now += 1; bob.play(correct); }
    cy.play(3);
    const { board, provisional } = page(server, 1000);
    // The first run of Ana is not among her latest three.
    assert.deepEqual(board, [{ rank: 1, displayName: 'ana', rating: 480, runs: 4, accuracy: 100 }, { rank: 2, displayName: 'bob', rating: 320, runs: 3, accuracy: 67 }]);
    assert.deepEqual(provisional, [{ displayName: 'cyd', rating: 480, runs: 1, accuracy: 100 }]);
    assert.deepEqual([bob.mine().rank, bob.mine().rating, cy.mine().rank], [2, 320, null]);
    const last = bob.play(3);
    assert.deepEqual([last.rating, last.ratingChange], [320, 0]);
  });

  it('puts the member who got there first before another with the same numbers', async () => {
    const { server } = await archive({ config: FREE });
    for (const [name, ms] of [['later', 500], ['sooner', 0]] as const) {
      const member = await player(server, name);
      member.clock.now = ms;
      for (let run = 0; run < 3; run += 1) member.play(3);
    }
    assert.deepEqual(page(server, 1000).board.map(({ displayName }) => displayName), ['sooner', 'later']);
  });

  it('names only active members who chose it, by nothing but their display names', async () => {
    const { server } = await archive({ config: FREE });
    const ana = await player(server, 'ana', { shown: false });
    for (let run = 0; run < 3; run += 1) ana.play(3);
    assert.deepEqual([page(server, 1).board, ana.mine().onBoard, ana.mine().rank, ana.mine().runs], [[], false, null, 3]);
    const cookie = await memberCookie(server, 'ana');
    const choose = (onBoard: boolean) => server.app.inject({ method: 'PUT', url: '/api/member/ranked/board', headers: { ...CSRF, cookie }, payload: { onBoard } });
    assert.deepEqual((await choose(true)).json(), { onBoard: true });
    const response = await server.app.inject('/api/ranked');
    assert.equal(response.json().mine, null);
    const shown = page(server, 1);
    assert.equal(shown.board[0].displayName, 'ana');
    assert.ok(!JSON.stringify(shown).includes(ana.id));
    server.context.db.prepare('UPDATE members SET is_active = 0 WHERE id = ?').run(ana.id);
    assert.deepEqual(page(server, 1).board, []);
    server.context.db.prepare('UPDATE members SET is_active = 1 WHERE id = ?').run(ana.id);
    await choose(false);
    assert.deepEqual(page(server, 1).board, []);
    assert.equal((await server.app.inject({ method: 'PUT', url: '/api/member/ranked/board', headers: CSRF, payload: { onBoard: true } })).statusCode, 401);
  });

  function addSeason(server: TestServer, name: string, from: number, to: number) {
    const id = randomUUID();
    server.context.db.prepare(`INSERT INTO ranked_seasons (id, name, starts_at, ends_at, created_at, updated_at) VALUES (?, ?, ?, ?, '', '')`)
      .run(id, name, at(from).toISOString(), at(to).toISOString());
    return id;
  }

  it('begins anew with each season, and between two', async () => {
    const { server } = await archive({ config: FREE });
    assert.deepEqual(page(server, 0).period, { season: null, startsAt: null, endsAt: null });
    addSeason(server, 'Spring', DAY, 2 * DAY);
    addSeason(server, 'Summer', 4 * DAY, 5 * DAY);
    const ana = await player(server, 'ana');
    const ratings = [0, DAY, 2 * DAY, 4 * DAY].map((ms, index) => {
      ana.clock.now = ms;
      const before = ana.mine();
      ana.play(index % 2 ? 3 : 0);
      return [before.season, before.runs, before.rating, ana.mine().rating, ana.mine().runs];
    });
    assert.deepEqual(ratings, [[null, 0, null, 0, 1], ['Spring', 0, null, 480, 1], [null, 0, null, 0, 1], ['Summer', 0, null, 480, 1]]);
    assert.equal(ana.mine().history.length, 4);
    assert.deepEqual(page(server, 3 * DAY).period, { season: null, startsAt: at(2 * DAY).toISOString(), endsAt: at(4 * DAY).toISOString() });
    assert.deepEqual(page(server, 6 * DAY).period, { season: null, startsAt: at(5 * DAY).toISOString(), endsAt: null });
  });

  it('is kept in the Hall of Fame once the season has ended, for those who are still shown', async () => {
    const { server } = await archive({ config: FREE });
    const id = addSeason(server, 'Spring', 0, DAY);
    const [ana, bob] = [await player(server, 'ana'), await player(server, 'bob')];
    for (const correct of [3, 3, 3]) ana.play(correct);
    for (const correct of [3, 3, 0]) bob.play(correct);
    const job = (ms: number) => asOperationOwner(() => runRankedJob(server.context, server.app.log, at(ms)));
    job(DAY - 1);
    assert.deepEqual(page(server, DAY - 1).hallOfFame, []);
    job(DAY);
    const spring = { id, name: 'Spring', startsAt: at(0).toISOString(), endsAt: at(DAY).toISOString() };
    assert.deepEqual(page(server, DAY).hallOfFame, [{ ...spring, entries: [{ rank: 1, displayName: 'ana', rating: 480, runs: 3, accuracy: 100 }] }]);
    // What happens afterwards changes nothing, and a hidden member leaves their place empty.
    server.context.db.prepare('UPDATE ranked_runs SET score = 0').run();
    job(2 * DAY);
    assert.equal(page(server, DAY).hallOfFame[0].entries[0].rating, 480);
    ana.show(false);
    assert.deepEqual(page(server, DAY).hallOfFame, [{ ...spring, entries: [] }]);
  });

  it('has its top on the home page, and the member’s numbers in My scores, which stay when it is off', async () => {
    const { server } = await archive({ config: '' });
    const { db } = server.context;
    const ana = await player(server, 'ana');
    const cookie = await memberCookie(server, 'ana');
    const ranked = async () => (await server.app.inject({ url: '/api/member/stats', headers: { cookie } })).json().ranked;
    assert.equal(await ranked(), null);
    const now = new Date().toISOString();
    for (let run = 0; run < 3; run += 1) {
      db.prepare(`INSERT INTO ranked_runs (id, member_id, status, question_count, seconds_per_question, score, correct_count, counted_count, started_at, finished_at, created_at, updated_at)
        VALUES (?, ?, 'finished', 3, 20, 300, 2, 3, ?, ?, ?, ?)`).run(randomUUID(), ana.id, now, now, now, now);
    }
    assert.deepEqual([(await ranked()).rating, (await ranked()).history.length], [300, 3]);
    db.prepare(`INSERT INTO settings (key, value, created_at, updated_at) VALUES ('ranked.enabled', 'true', ?, ?)`).run(now, now);
    assert.deepEqual((await server.app.inject('/api/home')).json().board, [{ rank: 1, displayName: 'ana', rating: 300, runs: 3, accuracy: 67 }]);
  });
});
