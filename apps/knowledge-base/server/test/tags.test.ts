import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { closedAfterTests } from '@agt/core/testing/server';
import type { ArticlePage } from '../../src/lib/articleList';
import type { Article } from '../../src/lib/articles';
import type { Tag } from '../../src/lib/tags';
import { CSRF, createMember, createTestServer, memberCookie, multipart, setupAdmin } from './helpers';
import type { TestServer } from './helpers';

const SHIPS = { name: 'Ships', color: '#FFB451' };
const ARTICLE = { title: 'Warp drives', body: 'How to build a warp drive at home.', securityLevel: 0, thumbnailId: null };

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';
const send = ({ app }: TestServer, method: Method, url: string, cookie?: string, payload?: object) =>
  app.inject({ method, url, headers: { ...CSRF, ...(cookie ? { cookie } : {}) }, payload });

async function answer<Body>(request: ReturnType<typeof send>, status = 200): Promise<Body> {
  const reply = await request;
  assert.equal(reply.statusCode, status, reply.body);
  return reply.body ? reply.json() : undefined as Body;
}
async function refused(request: ReturnType<typeof send>, ...errors: string[]) {
  const { fields } = await answer<{ fields: { field: string; code: string }[] }>(request, 400);
  assert.deepEqual(fields.map(({ field, code }) => `${field} ${code}`), errors);
}

const createTag = async (test: TestServer, cookie: string, payload: object = SHIPS) =>
  (await answer<{ tag: Tag }>(send(test, 'POST', '/api/member/tags', cookie, payload), 201)).tag;
const createArticle = async (test: TestServer, cookie: string, payload: object) =>
  (await answer<{ article: Article }>(send(test, 'POST', '/api/member/articles', cookie, { ...ARTICLE, tagIds: [], ...payload }), 201)).article;
const replace = async (test: TestServer, cookie: string, { id, title, body, securityLevel, version }: Article, tagIds: string[]) =>
  (await answer<{ article: Article }>(send(test, 'PUT', `/api/member/articles/${id}`, cookie, { title, body, securityLevel, version, tagIds, thumbnailId: null }))).article;
const read = (test: TestServer, { id }: Article) => answer<Article>(send(test, 'GET', `/api/articles/${id}`));
const names = ({ tags }: Pick<Article, 'tags'>) => tags.map(({ name }) => name);

const start = closedAfterTests(createTestServer);
async function server() {
  const test = await start();
  await createMember(test, { securityLevel: 2 });
  await createMember(test, { username: 'moderator1', displayName: 'Moderator One', role: 'Moderator', securityLevel: 5 });
  return { test, editor: await memberCookie(test, 'editor1'), moderator: await memberCookie(test, 'moderator1') };
}

describe('tags', () => {
  it('are changed by Moderators only, and seen by whoever may read', async () => {
    const { test, editor, moderator } = await server();
    const admin = await setupAdmin(test);
    const tag = await createTag(test, moderator);
    assert.deepEqual(tag, { id: tag.id, name: 'Ships', color: '#ffb451' });
    for (const [cookie, status] of [[undefined, 401], [admin, 401], [editor, 403]] as const) {
      await answer(send(test, 'POST', '/api/member/tags', cookie, { name: 'Mine', color: '#ffffff' }), status);
      await answer(send(test, 'PUT', `/api/member/tags/${tag.id}`, cookie, { name: 'Mine', color: '#ffffff' }), status);
      await answer(send(test, 'DELETE', `/api/member/tags/${tag.id}`, cookie), status);
    }
    const bare = await test.app.inject({ method: 'DELETE', url: `/api/member/tags/${tag.id}`, headers: { cookie: moderator } });
    assert.equal(bare.json().error, 'csrf');
    assert.deepEqual(await answer(send(test, 'GET', '/api/tags')), { items: [tag] });

    await answer(send(test, 'PUT', '/api/admin/settings', admin, { values: { 'access.allowPublicBrowsing': false } }));
    assert.equal((await answer<{ error: string }>(send(test, 'GET', '/api/tags'), 403)).error, 'public_browsing_closed');
    assert.deepEqual(await answer(send(test, 'GET', '/api/tags', editor)), { items: [tag] });
  });

  it('have a name that no other has, whatever its capitals, and a colour', async () => {
    const { test, moderator } = await server();
    const ships = await createTag(test, moderator, { ...SHIPS, name: '  Ships ' });
    const bases = await createTag(test, moderator, { name: 'bases', color: '#00ff00' });
    const post = (payload: object) => send(test, 'POST', '/api/member/tags', moderator, payload);
    await refused(post({ ...SHIPS, name: 'SHIPS' }), 'name duplicate');
    await refused(post({ name: ' ', color: 'orange' }), 'name required', 'color invalid_format');
    await refused(post({ ...SHIPS, name: 'x'.repeat(41) }), 'name too_long');
    await refused(send(test, 'PUT', `/api/member/tags/${bases.id}`, moderator, SHIPS), 'name duplicate');
    // Its own name in other capitals is no duplicate.
    await answer(send(test, 'PUT', `/api/member/tags/${ships.id}`, moderator, { ...SHIPS, name: 'SHIPS' }));
    const { items } = await answer<{ items: Tag[] }>(send(test, 'GET', '/api/tags'));
    assert.deepEqual(items.map(({ name }) => name), ['bases', 'SHIPS']);
    await answer(send(test, 'PUT', '/api/member/tags/nothing', moderator, SHIPS), 404);
    await answer(send(test, 'DELETE', `/api/member/tags/${crypto.randomUUID()}`, moderator), 404);
  });

  it('are on articles in the order the writer chose, and in every version', async () => {
    const { test, editor, moderator } = await server();
    const [a, b, c] = await Promise.all(['A', 'B', 'C'].map((name) => createTag(test, moderator, { ...SHIPS, name })));
    let article = await createArticle(test, editor, { tagIds: [c.id, a.id] });
    assert.deepEqual(names(article), ['C', 'A']);
    article = await replace(test, editor, article, [a.id, c.id, b.id]);
    assert.deepEqual([names(article), article.version], [['A', 'C', 'B'], 2]);
    assert.deepEqual(article, await read(test, article));
    // The same tags are no change.
    assert.equal((await replace(test, editor, article, [a.id, c.id, b.id])).version, 2);
    // Pinning keeps them.
    article = (await answer<{ article: Article }>(send(test, 'POST', `/api/member/articles/${article.id}/pin`, moderator, { version: 2 }))).article;
    assert.deepEqual(names(article), ['A', 'C', 'B']);
    const versions = test.context.db.prepare('SELECT tags FROM article_revisions ORDER BY version').all() as { tags: string }[];
    assert.deepEqual(versions.map(({ tags }) => JSON.parse(tags)), [[c.id, a.id], [a.id, c.id, b.id], [a.id, c.id, b.id]]);
  });

  it('are twelve at most, each once, and all of them exist', async () => {
    const { test, editor, moderator } = await server();
    const ids = await Promise.all(Array.from({ length: 13 }, async (_, index) => (await createTag(test, moderator, { ...SHIPS, name: `Tag ${index}` })).id));
    const post = (tagIds: string[]) => send(test, 'POST', '/api/member/articles', editor, { ...ARTICLE, tagIds });
    await refused(post(ids), 'tagIds too_many');
    await refused(post([ids[0], ids[0]]), 'tagIds not_allowed');
    await refused(post([ids[0], crypto.randomUUID()]), 'tagIds not_allowed');
    assert.equal((await createArticle(test, editor, { tagIds: ids.slice(1) })).tags.length, 12);
  });

  it('change on every article at once, without a new version, and disappear when deleted', async () => {
    const { test, editor, moderator } = await server();
    const tag = await createTag(test, moderator);
    const other = await createTag(test, moderator, { ...SHIPS, name: 'Other' });
    const article = await createArticle(test, editor, { tagIds: [tag.id, other.id] });
    await answer(send(test, 'PUT', `/api/member/tags/${tag.id}`, moderator, { name: 'Freighters', color: '#8fd3ff' }));
    let now = await read(test, article);
    assert.deepEqual([now.tags[0], now.version], [{ id: tag.id, name: 'Freighters', color: '#8fd3ff' }, 1]);
    await answer(send(test, 'DELETE', `/api/member/tags/${tag.id}`, moderator), 204);
    now = await read(test, article);
    assert.deepEqual([names(now), now.version], [['Other'], 1]);
  });

  it('filter the list, together with the level, the marks, a search and its pages', async () => {
    const { test, editor, moderator } = await server();
    const ships = await createTag(test, moderator);
    const one = await createArticle(test, moderator, { title: 'One', tagIds: [ships.id] });
    await createArticle(test, moderator, { title: 'Two', tagIds: [ships.id], securityLevel: 2 });
    await createArticle(test, moderator, { title: 'Three', tagIds: [ships.id], securityLevel: 4 });
    await createArticle(test, moderator, { title: 'Four' });
    await answer(send(test, 'POST', `/api/member/articles/${one.id}/pin`, moderator, { version: 1 }));
    await answer(send(test, 'POST', `/api/member/articles/${one.id}/verify`, moderator, { version: 2 }));

    const list = async (query: string, cookie?: string) => {
      const { items, total } = await answer<ArticlePage>(send(test, 'GET', `/api/articles?sort=createdAt&order=asc&${query}`, cookie));
      assert.equal(items.length, total);
      return items.map(({ title }) => title);
    };
    // Nothing hints at an article above the reader's level.
    assert.deepEqual(await list(`tag=${ships.id}`), ['One']);
    assert.deepEqual(await list(`tag=${ships.id}`, editor), ['One', 'Two']);
    assert.deepEqual(await list(`tag=${ships.id}`, moderator), ['One', 'Two', 'Three']);
    assert.deepEqual(await list('level=4', editor), []);
    assert.deepEqual(await list('level=2', editor), ['Two']);
    assert.deepEqual(await list('level=0'), ['One', 'Four']);
    assert.deepEqual(await list('pinned=true', moderator), ['One']);
    assert.deepEqual(await list('verified=false', editor), ['Two', 'Four']);
    assert.deepEqual(await list('protected=true', moderator), []);
    assert.deepEqual(await list(`tag=${ships.id}&pinned=false&level=2&q=warp`, moderator), ['Two']);
    assert.deepEqual(await list('tag=nothing', moderator), []);
    await answer(send(test, 'GET', '/api/articles?level=6'), 400);

    const first = await answer<ArticlePage>(send(test, 'GET', `/api/articles?tag=${ships.id}&limit=2`, moderator));
    const next = await answer<ArticlePage>(send(test, 'GET', `/api/articles?tag=${ships.id}&limit=2&cursor=${first.nextCursor}`, moderator));
    assert.deepEqual([first.total, [...first.items, ...next.items].map(({ title }) => title), next.nextCursor], [3, ['One', 'Three', 'Two'], null]);
    assert.deepEqual(first.items[0].tags, [ships]);
  });

  it('are audited, and come back with a backup', async () => {
    const { test, moderator } = await server();
    const admin = await setupAdmin(test);
    const tag = await createTag(test, moderator);
    const article = await createArticle(test, moderator, { tagIds: [tag.id] });
    const backup = await test.app.inject({ method: 'GET', url: '/api/admin/backup', headers: { cookie: admin } });
    assert.equal(backup.statusCode, 200);
    await answer(send(test, 'PUT', `/api/member/tags/${tag.id}`, moderator, { ...SHIPS, name: 'Freighters' }));
    await answer(send(test, 'DELETE', `/api/member/tags/${tag.id}`, moderator), 204);
    const { items } = await answer<{ items: { targetType: string | null; details: object }[] }>(send(test, 'GET', '/api/admin/logs/audit', admin));
    const entries = items.filter(({ targetType }) => targetType === 'tag').map(({ details }) => details);
    assert.deepEqual(entries, [{ name: 'Freighters' }, { name: 'Freighters', fields: ['name'] }, { name: 'Ships' }]);

    const form = multipart({ action: 'restore' }, [{ name: 'backup', fileName: 'backup.zip', contentType: 'application/zip', data: backup.rawPayload }]);
    const restored = await test.app.inject({ method: 'POST', url: '/api/admin/restore', headers: { ...CSRF, cookie: admin, ...form.headers }, payload: form.payload });
    assert.equal(restored.statusCode, 200, restored.body);
    assert.deepEqual((await read(test, article)).tags, [tag]);
  });
});
