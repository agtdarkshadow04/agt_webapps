import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { closedAfterTests, setupAdmin } from '@agt/core/testing/server';
import type { AdminSeason } from '../../src/lib/seasons';
import type { SheetReport } from '../../src/lib/sheetImport';
import { CSRF, addCategory, addQuestion, createStaff, createTestServer } from './helpers';

// What only the Admin does: the categories of the Daily Challenge and of ranked runs, the seasons, and the import of the sheet.

const testServer = closedAfterTests(() => createTestServer());
type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';

async function dashboard() {
  const server = await testServer();
  const cookie = await setupAdmin(server);
  const send = (method: Method, path: string, payload?: object, as = cookie) =>
    server.app.inject({ method, url: `/api/admin/${path}`, headers: { cookie: as, ...CSRF }, ...(payload && { payload }) });
  const audited = (targetType: string) => server.context.logs.listAudit({}, 50).items.filter((entry) => entry.targetType === targetType && entry.outcome === 'success').map(({ details }) => details);
  return { server, send, audited };
}
type Response = Awaited<ReturnType<Awaited<ReturnType<typeof dashboard>>['send']>>;
const problems = (response: Response) => response.json().fields?.map(({ field, code }: { field: string; code: string }) => `${field} ${code}`);

const DAY = 86_400_000;
const inDays = (days: number) => new Date(Date.now() + days * DAY).toISOString();

it('only the Admin gets there', async () => {
  const { server, send } = await dashboard();
  const { moderator } = await createStaff(server);
  const season = { name: 'x', startsAt: inDays(1), endsAt: inDays(2) };
  for (const [method, path, body] of [
    ['GET', 'game-categories'], ['PUT', 'game-categories', { items: [] }], ['GET', 'ranked-seasons'], ['POST', 'ranked-seasons', season],
    ['POST', 'import', { preview: true, categories: 'x', questions: '' }],
  ] as [Method, string, object?][]) assert.equal((await send(method, path, body, moderator.cookie)).statusCode, 401, `${method} ${path}`);
});

it('the Admin chooses the categories of the Daily Challenge and of ranked runs', async () => {
  const { server, send, audited } = await dashboard();
  const space = addCategory(server);
  const life = addCategory(server, { shortName: 'bio', name: 'Biology' });
  addQuestion(server, space.id);
  addQuestion(server, space.id, { prompt: 'A draft?', status: 'draft' });
  addQuestion(server, life.id);
  const { items } = (await send('GET', 'game-categories')).json();
  assert.deepEqual(items.map(({ name, daily, ranked, dailyQuestions }: Record<string, unknown>) => [name, daily, ranked, dailyQuestions]).sort(), [['Biology', true, true, 1], ['Space', true, true, 1]]);
  const choice = [{ id: space.id, daily: false, ranked: true }, { id: life.id, daily: true, ranked: true }, { id: '40000000-0000-4000-8000-000000000001', daily: true, ranked: true }];
  const saved = await send('PUT', 'game-categories', { items: choice });
  assert.equal(saved.json().items.find(({ id }: { id: string }) => id === space.id).daily, false);
  assert.deepEqual(audited('category'), [{ changed: [{ name: 'Space', daily: false, ranked: true }] }]);
  const daily = (await server.app.inject({ url: '/api/daily' })).json();
  assert.equal(daily.questions.length, 1, 'only Biology is left');
});

describe('planning seasons', () => {
  it('creates, changes and deletes one that has not started', async () => {
    const { send, audited } = await dashboard();
    const created = await send('POST', 'ranked-seasons', { name: ' Spring ', startsAt: inDays(1), endsAt: inDays(30) });
    assert.equal(created.statusCode, 201, created.body);
    const season = created.json().season as AdminSeason;
    assert.deepEqual([season.name, season.status, season.version], ['Spring', 'upcoming', 1]);
    const path = `ranked-seasons/${season.id}`;
    const changed = await send('PUT', path, { version: 1, name: 'Summer', startsAt: '2099-01-01T00:00Z', endsAt: inDays(60_000) });
    assert.deepEqual([changed.json().season.name, changed.json().season.startsAt], ['Summer', '2099-01-01T00:00:00.000Z']);
    for (const response of [await send('PUT', path, { version: 1, name: 'x', startsAt: inDays(1), endsAt: inDays(2) }), await send('DELETE', `${path}?version=1`)]) {
      assert.deepEqual([response.statusCode, response.json().error], [409, 'conflict']);
    }
    assert.equal((await send('DELETE', `${path}?version=2`)).statusCode, 204);
    assert.deepEqual((await send('GET', 'ranked-seasons')).json().items, []);
    assert.deepEqual(audited('ranked_season'), [{ name: 'Summer' }, { name: 'Summer', changed: ['name', 'startsAt', 'endsAt'] }, { name: 'Spring' }]);
  });

  it('refuses mistakes, the past and overlaps', async () => {
    const { send } = await dashboard();
    const create = (name: string, startsAt: string, endsAt: string) => send('POST', 'ranked-seasons', { name, startsAt, endsAt });
    assert.deepEqual(problems(await create(' ', 'soon', '')), ['name required', 'startsAt invalid_format', 'endsAt required']);
    assert.deepEqual(problems(await create('x'.repeat(81), inDays(3), inDays(2))), ['name too_long', 'endsAt not_after_start']);
    assert.deepEqual(problems(await create('Past', inDays(-1), inDays(1))), ['startsAt in_the_past']);
    const [from, to] = [inDays(10), inDays(20)];
    assert.equal((await create('First', from, to)).statusCode, 201);
    const overlap = await create('Second', inDays(15), inDays(25));
    assert.deepEqual([problems(overlap), overlap.json().fields[0].params], [['startsAt season_overlap'], { name: 'First' }]);
    assert.deepEqual(problems(await create('Second', inDays(5), inDays(15))), ['endsAt season_overlap']);
    assert.equal((await create('Second', to, inDays(25))).statusCode, 201, 'one begins when the other ends');
  });

  it('keeps what a season that has started counts on', async () => {
    const { server, send } = await dashboard();
    const add = (id: string, from: string, to: string) => server.context.db.prepare('INSERT INTO ranked_seasons (id, name, starts_at, ends_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, id[0], from, to, from, from);
    const [ended, running] = ['10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001'];
    const [a, b, c, d] = [inDays(-9), inDays(-5), inDays(-2), inDays(5)];
    add(ended, a, b);
    add(running, c, d);
    const put = (id: string, version: number, startsAt: string, endsAt: string) => send('PUT', `ranked-seasons/${id}`, { version, name: 'New', startsAt, endsAt });
    assert.deepEqual(problems(await put(ended, 1, a, inDays(-4))), ['endsAt locked']);
    assert.deepEqual(problems(await put(running, 1, inDays(-1), d)), ['startsAt locked']);
    assert.deepEqual(problems(await put(running, 1, c, inDays(-1))), ['endsAt in_the_past']);
    assert.equal((await put(ended, 1, a, b)).json().season.status, 'finished');
    assert.equal((await put(running, 1, c, inDays(9))).json().season.status, 'running');
    for (const id of [ended, running]) {
      const response = await send('DELETE', `ranked-seasons/${id}?version=2`);
      assert.deepEqual([response.statusCode, response.json().error], [409, 'season_started']);
    }
  });
});

describe('the import of the sheet', () => {
  const sheet = (name: string) => readFileSync(`tests/fixtures/sheet/${name}.csv`, 'utf8');
  const files = { categories: sheet('validCategories'), questions: sheet('pendingQuestions') };

  it('previews without writing, imports once, and then finds nothing new', async () => {
    const { server, send } = await dashboard();
    const run = async (preview: boolean) => (await send('POST', 'import', { preview, ...files })).json() as SheetReport;
    const count = () => server.context.db.prepare('SELECT count(*) FROM questions').pluck().get();
    const expected = { categories: { added: 2, skipped: 0 }, questions: { added: 3, skipped: 0, approved: 2, pending: 1 }, problems: [] };
    assert.deepEqual(await run(true), { imported: false, ...expected });
    assert.equal(count(), 0);
    assert.deepEqual(await run(false), { imported: true, ...expected });
    assert.equal(count(), 3);
    assert.deepEqual(server.context.db.prepare(`SELECT name, status, review_note AS note, author_credit AS credit FROM questions JOIN categories ON categories.id = category_id ORDER BY prompt`).all(), [
      { name: 'Old Ships', status: 'pending', note: 'Check the year.', credit: null },
      { name: 'Deep Space', status: 'approved', note: '', credit: 'Ana' },
      { name: 'Deep Space', status: 'approved', note: '', credit: 'Ana' },
    ]);
    assert.deepEqual(await run(false), { imported: true, categories: { added: 0, skipped: 2 }, questions: { added: 0, skipped: 3, approved: 0, pending: 0 }, problems: [] });
    assert.equal(count(), 3);
    assert.doesNotMatch(JSON.stringify(server.context.logs.listAudit({}, 50).items), /Sirius|Check the year/);
  });

  it('writes nothing while a row has a problem', async () => {
    const { server, send } = await dashboard();
    addCategory(server, { shortName: 'DEEP', name: 'Another' });
    const report = (await send('POST', 'import', { preview: false, categories: files.categories, questions: files.questions.replace('Old Ships', 'New Ships') })).json() as SheetReport;
    assert.equal(report.imported, false);
    assert.deepEqual(report.problems.map(({ field, code, params }) => [field, code, params?.row, params?.column]), [['categories', 'duplicate', 2, 'catNameShort'], ['questions', 'not_allowed', 4, 'category']]);
    assert.equal(server.context.db.prepare('SELECT count(*) FROM questions').pluck().get(), 0);
    const nothing = await send('POST', 'import', { preview: true, categories: '', questions: '' });
    assert.deepEqual([nothing.statusCode, nothing.json().error], [400, 'file_required']);
    assert.equal((await send('POST', 'import', { preview: true, categories: 'x'.repeat(900_001), questions: '' })).statusCode, 400);
  });
});
