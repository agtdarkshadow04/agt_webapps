import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { closedAfterTests } from '@agt/core/testing/server';
import type { CategoryInput, ManagedCategory } from '../../src/lib/categories';
import { getQuestion } from '../repository/questions';
import { CSRF, addCategory, addQuestion, createStaff, createTestServer, uploadPng } from './helpers';
import type { TestServer } from './helpers';

const testServer = closedAfterTests(() => createTestServer());
const URL = '/api/member/categories';

async function game() {
  const server = await testServer();
  return { server, ...await createStaff(server) };
}
const input = (more: Partial<CategoryInput> = {}): CategoryInput =>
  ({ shortName: 'bio', name: 'Biology', description: 'Life.', priority: 20, coverImageId: null, coverAlt: '', ...more });
type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';
const send = (server: TestServer, { cookie }: { cookie: string }, method: Method, path = '', payload?: object) =>
  server.app.inject({ method, url: `${path.startsWith('/api') ? '' : URL}${path}`, headers: { cookie, ...CSRF }, ...(payload && { payload }) });
const problems = (response: { json: () => { fields?: { field: string; code: string }[] } }) => response.json().fields?.map(({ field, code }) => `${field} ${code}`);

describe('managing the categories', () => {
  it('is for Moderators only', async () => {
    const { server, writer, player } = await game();
    const { id } = addCategory(server);
    for (const who of [writer, player]) {
      for (const [method, path, body] of [
        ['GET', ''], ['POST', '', input()], ['PUT', `/${id}`, { version: 1, ...input() }], ['DELETE', `/${id}?version=1`],
        ['POST', `/${id}/move-questions`, { targetCategoryId: id }], ['PUT', '/api/member/featured-category', { categoryId: id }],
      ] as [Method, string, object?][]) assert.equal((await send(server, who, method, path, body)).statusCode, 403, `${method} ${path}`);
    }
  });

  it('creates, changes and deletes one, with the version that the Moderator saw', async () => {
    const { server, moderator } = await game();
    const created = await send(server, moderator, 'POST', '', input({ name: ' Biology ' }));
    assert.equal(created.statusCode, 201, created.body);
    const { id, name, version, questions } = created.json().category as ManagedCategory;
    assert.deepEqual([name, version, questions], ['Biology', 1, { draft: 0, pending: 0, approved: 0, rejected: 0 }]);
    const changed = await send(server, moderator, 'PUT', `/${id}`, { version, ...input({ shortName: 'life', priority: 0 }) });
    assert.deepEqual([changed.json().category.shortName, changed.json().category.priority, changed.json().category.version], ['life', 0, 2]);
    for (const response of [await send(server, moderator, 'PUT', `/${id}`, { version, ...input() }), await send(server, moderator, 'DELETE', `/${id}?version=1`)]) {
      assert.deepEqual([response.statusCode, response.json().error], [409, 'conflict']);
    }
    assert.equal((await send(server, moderator, 'DELETE', `/${id}?version=2`)).statusCode, 204);
    assert.equal((await send(server, moderator, 'DELETE', `/${id}?version=2`)).statusCode, 404);
    const audit = server.context.logs.listAudit({}, 50).items.filter(({ targetType, outcome }) => targetType === 'category' && outcome === 'success');
    assert.deepEqual(audit.map(({ details }) => details), [{ shortName: 'life' }, { shortName: 'life', changed: ['shortName', 'priority'] }, { shortName: 'bio' }]);
  });

  it('checks every field, and that no other category has the names', async () => {
    const { server, moderator } = await game();
    const { id } = addCategory(server);
    const wrong = async (more: Partial<CategoryInput>) => problems(await send(server, moderator, 'POST', '', input(more)));
    assert.deepEqual(await wrong({ shortName: '', name: ' ', description: '', priority: 101 }), ['shortName required', 'name required', 'description required', 'priority out_of_range']);
    assert.deepEqual(await wrong({ shortName: 'a b', name: 'x'.repeat(101), description: 'x'.repeat(301) }), ['shortName invalid_format', 'name too_long', 'description too_long']);
    assert.deepEqual(await wrong({ shortName: 'x'.repeat(17) }), ['shortName too_long']);
    assert.deepEqual(await wrong({ shortName: 'SPACE', name: 'sPace' }), ['shortName duplicate', 'name duplicate']);
    assert.equal((await send(server, moderator, 'PUT', `/${id}`, { version: 1, ...input({ shortName: 'Space', name: 'SPACE' }) })).statusCode, 200, 'its own names');
  });

  it('has a cover with a description, which goes when nothing shows it', async () => {
    const { server, moderator, writer } = await game();
    const image = await uploadPng(server, moderator);
    const theirs = await uploadPng(server, writer);
    assert.deepEqual(problems(await send(server, moderator, 'POST', '', input({ coverImageId: theirs.id, coverAlt: 'Cells' }))), ['coverImageId not_allowed']);
    assert.deepEqual(problems(await send(server, moderator, 'POST', '', input({ coverImageId: image.id }))), ['coverAlt required']);
    const { category } = (await send(server, moderator, 'POST', '', input({ coverImageId: image.id, coverAlt: 'Cells' }))).json() as { category: ManagedCategory };
    assert.equal(category.coverUrl, image.url);
    const see = () => server.app.inject({ url: image.url }).then(({ statusCode }) => statusCode);
    assert.equal(await see(), 200);
    assert.deepEqual((await server.app.inject({ url: '/api/categories' })).json().items[0].cover, { url: image.url, alt: 'Cells' });
    await send(server, moderator, 'PUT', `/${category.id}`, { version: 1, ...input() });
    assert.equal(await see(), 404);
    await send(server, moderator, 'PUT', `/${category.id}`, { version: 2, ...input({ coverImageId: image.id, coverAlt: 'Cells' }) });
    await send(server, moderator, 'DELETE', `/${category.id}?version=3`);
    assert.equal(server.context.db.prepare('SELECT count(*) FROM upload_uses').pluck().get(), 0);
  });

  it('moves the questions, whatever their status, before the category can go', async () => {
    const { server, moderator, writer } = await game();
    const space = addCategory(server);
    const life = addCategory(server, { shortName: 'bio', name: 'Biology' });
    const question = addQuestion(server, space.id);
    addQuestion(server, space.id, { prompt: 'A draft?', status: 'draft', createdBy: writer.id });
    addQuestion(server, life.id, { prompt: 'WHICH one?' });
    const full = await send(server, moderator, 'DELETE', `/${space.id}?version=1`);
    assert.deepEqual([full.statusCode, full.json().error, full.json().params], [409, 'category_not_empty', { count: 2 }]);

    const move = (targetCategoryId: string) => send(server, moderator, 'POST', `/${space.id}/move-questions`, { targetCategoryId });
    assert.deepEqual(problems(await move('')), ['targetCategoryId required']);
    assert.deepEqual(problems(await move(space.id)), ['targetCategoryId not_allowed']);
    assert.deepEqual(problems(await move('40000000-0000-4000-8000-000000000001')), ['targetCategoryId not_allowed']);
    assert.deepEqual((await move(life.id)).json(), { moved: 2, sameText: 1 });
    const { categoryId, version } = getQuestion(server.context.db, question.id)!;
    assert.deepEqual([categoryId, version], [life.id, 2]);
    const { items } = (await send(server, moderator, 'GET')).json() as { items: ManagedCategory[] };
    assert.deepEqual(items.map(({ shortName, questions }) => [shortName, questions.draft, questions.approved]), [['bio', 1, 2], ['space', 0, 0]]);
    assert.equal((await send(server, moderator, 'DELETE', `/${space.id}?version=1`)).statusCode, 204);
  });

  it('puts one on the home page, until it is taken off', async () => {
    const { server, moderator } = await game();
    const categories = [addCategory(server), addCategory(server, { shortName: 'bio', name: 'Biology' })];
    for (const { id } of categories) addQuestion(server, id);
    const feature = async (categoryId: string | null) => (await send(server, moderator, 'PUT', '/api/member/featured-category', { categoryId })).statusCode;
    const featured = async () => (await server.app.inject({ url: '/api/home' })).json().featured;
    for (const { id } of categories) {
      assert.equal(await feature(id), 204);
      assert.deepEqual([(await featured()).category.id, (await featured()).chosen], [id, true]);
    }
    assert.equal(await feature('40000000-0000-4000-8000-000000000001'), 404);
    assert.equal((await featured()).chosen, true, 'nothing changed');
    assert.equal(await feature(null), 204);
    assert.equal((await featured()).chosen, false);
  });
});
