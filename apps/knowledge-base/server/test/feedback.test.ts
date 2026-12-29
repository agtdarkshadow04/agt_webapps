import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { closedAfterTests } from '@agt/core/testing/server';
import type { InventoryPage, Statistics } from '../../src/lib/articleList';
import type { Article } from '../../src/lib/articles';
import type { FeedbackPage } from '../../src/lib/feedback';
import { CSRF, createMember, createTestServer, memberCookie, multipart, setupAdmin } from './helpers';

const start = closedAfterTests(createTestServer);

async function server() {
  const test = await start();
  const { id: editorId } = await createMember(test, { securityLevel: 1 });
  await createMember(test, { username: 'moderator1', displayName: 'Moderator One', role: 'Moderator', securityLevel: 1 });
  await createMember(test, { username: 'moderator2', displayName: 'Moderator Two', role: 'Moderator', securityLevel: 5 });
  const call = async <Body>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, cookie?: string, payload?: object, status = 200): Promise<Body> => {
    const reply = await test.app.inject({ method, url, headers: { ...CSRF, ...(cookie ? { cookie } : {}) }, payload });
    assert.equal(reply.statusCode, status, `${method} ${url}: ${reply.body}`);
    return reply.body ? reply.json() : undefined as Body;
  };
  const chief = await memberCookie(test, 'moderator2');
  const url = ({ id }: Pick<Article, 'id'>) => `/api/member/articles/${id}/answer`;
  return {
    test, call, chief, editorId, url,
    editor: await memberCookie(test, 'editor1'), moderator: await memberCookie(test, 'moderator1'), admin: await setupAdmin(test),
    create: async (title: string, securityLevel = 0) => (await call<{ article: Article }>('POST', '/api/member/articles', chief,
      { title, body: 'How to build a warp drive at home.', securityLevel, tagIds: [], thumbnailId: null }, 201)).article,
    given: async (cookie: string, article: Article) => (await call<{ answer: string | null }>('GET', url(article), cookie)).answer,
    say: (cookie: string, article: Article, answer: string) => call('PUT', url(article), cookie, { answer }),
    rows: () => (test.context.db.prepare('SELECT count(*) AS count FROM article_answers').get() as { count: number }).count,
  };
}

describe('"Was this helpful?"', () => {
  it('has one answer from each member, who can change it and take it back', async () => {
    const { call, editor, chief, create, given, say, rows, url } = await server();
    const article = await create('Warp drives');
    assert.equal(await given(editor, article), null);
    assert.deepEqual(await say(editor, article, 'yes'), { answer: 'yes', notices: [] });
    await say(chief, article, 'yes');
    for (const _ of [1, 2]) await say(editor, article, 'no');
    assert.deepEqual([await given(editor, article), await given(chief, article), rows()], ['no', 'yes', 2]);
    for (const _ of [1, 2]) await call('DELETE', url(article), editor, undefined, 204);
    assert.deepEqual([await given(editor, article), await given(chief, article), rows()], [null, 'yes', 1]);
  });

  it('is for members, about articles they can read', async () => {
    const { test, call, editor, admin, create, rows, url } = await server();
    const [open, secret] = [await create('Warp drives'), await create('Secret drives', 2)];
    for (const [cookie, article, status] of [[undefined, open, 401], [admin, open, 401], [editor, secret, 404], [editor, { id: 'nothing' }, 404]] as const) {
      await call('GET', url(article), cookie, undefined, status);
      await call('PUT', url(article), cookie, { answer: 'yes' }, status);
      await call('DELETE', url(article), cookie, undefined, status);
    }
    for (const body of [{ answer: 'maybe' }, { answer: null }, {}, { answer: 'yes', memberId: 'x' }]) await call('PUT', url(open), editor, body, 400);
    const bare = await test.app.inject({ method: 'PUT', url: url(open), headers: { cookie: editor }, payload: { answer: 'yes' } });
    assert.equal(bare.json().error, 'csrf');
    assert.equal(rows(), 0);
  });

  it('goes with its article and its member, and the log keeps what was answered to itself', async () => {
    const { call, editor, moderator, chief, admin, editorId, create, say, rows, url } = await server();
    const [kept, deleted] = [await create('Warp drives'), await create('Old drives')];
    for (const article of [kept, deleted]) for (const cookie of [editor, moderator]) await say(cookie, article, 'no');
    await call('DELETE', url(kept), moderator, undefined, 204);
    const { items } = await call<{ items: { action: string; targetId: string | null; details: object }[] }>('GET', '/api/admin/logs/audit', admin);
    const answers = items.filter(({ action }) => /Answer/.test(action));
    assert.deepEqual(answers.map(({ targetId }) => targetId).sort(), [kept.id, kept.id, kept.id, deleted.id, deleted.id].sort());
    for (const { details } of answers) assert.deepEqual(Object.keys(details), ['title']);
    await call('DELETE', `/api/member/articles/${deleted.id}?version=1`, chief, undefined, 204);
    assert.equal(rows(), 1);
    await call('DELETE', `/api/admin/members/${editorId}`, admin, undefined, 204);
    assert.equal(rows(), 0);
  });

  it('is counted for Moderators, most No first, without who answered or what they may not read', async () => {
    const { call, editor, moderator, chief, admin, create, say } = await server();
    const [mixed, liked, disliked, secret] = [await create('Mixed'), await create('Liked'), await create('Disliked', 1), await create('Secret', 5)];
    await create('Unanswered');
    for (const cookie of [editor, moderator, chief]) {
      await say(cookie, mixed, cookie === editor ? 'yes' : 'no');
      await say(cookie, liked, 'yes');
      if (cookie !== editor) await say(cookie, disliked, 'no');
    }
    await say(chief, secret, 'no');
    for (const [cookie, status] of [[undefined, 401], [admin, 401], [editor, 403]] as const) await call('GET', '/api/member/feedback', cookie, undefined, status);

    const all = await call<FeedbackPage>('GET', '/api/member/feedback', chief);
    assert.deepEqual(all, {
      items: [
        { id: disliked.id, title: 'Disliked', yes: 0, no: 2 }, { id: mixed.id, title: 'Mixed', yes: 1, no: 2 },
        { id: secret.id, title: 'Secret', yes: 0, no: 1 }, { id: liked.id, title: 'Liked', yes: 3, no: 0 },
      ],
      nextCursor: null,
    });
    assert.deepEqual((await call<FeedbackPage>('GET', '/api/member/feedback', moderator)).items.map(({ title }) => title), ['Disliked', 'Mixed', 'Liked']);

    const paged: FeedbackPage['items'] = [];
    let cursor: string | null = '';
    while (cursor !== null) {
      const page: FeedbackPage = await call('GET', `/api/member/feedback?limit=1${cursor && `&cursor=${cursor}`}`, chief);
      paged.push(...page.items);
      cursor = page.nextCursor;
    }
    assert.deepEqual(paged, all.items);
    for (const query of ['cursor=nothing', 'limit=0', 'limit=101']) await call('GET', `/api/member/feedback?${query}`, chief, undefined, 400);
  });

  it('comes back with a backup', async () => {
    const { test, editor, admin, create, given, say } = await server();
    const article = await create('Warp drives');
    await say(editor, article, 'yes');
    const backup = await test.app.inject({ method: 'GET', url: '/api/admin/backup', headers: { cookie: admin } });
    await say(editor, article, 'no');
    const form = multipart({ action: 'restore' }, [{ name: 'backup', fileName: 'backup.zip', contentType: 'application/zip', data: backup.rawPayload }]);
    const restored = await test.app.inject({ method: 'POST', url: '/api/admin/restore', headers: { ...CSRF, cookie: admin, ...form.headers }, payload: form.payload });
    assert.equal(restored.statusCode, 200, restored.body);
    // A restore signs everybody out.
    assert.equal(await given(await memberCookie(test, 'editor1'), article), 'yes');
  });
});

describe('the Admin\'s data', () => {
  it('counts everything, and lists the articles of every level without their text', async () => {
    const { call, editor, chief, admin, create } = await server();
    const empty = await call<Statistics>('GET', '/api/admin/statistics', admin);
    assert.deepEqual(empty, { articles: 0, levels: [0, 0, 0, 0, 0, 0], pinned: 0, protected: 0, verified: 0, versions: 0, tags: 0 });
    const [open, secret] = [await create('Warp drives'), await create('Secret drives', 5)];
    await create('Public bases');
    await call('POST', `/api/member/articles/${secret.id}/protect`, chief, { version: 1 });
    await call('POST', '/api/member/tags', chief, { name: 'Ships', color: '#ffb451' }, 201);
    assert.deepEqual(await call('GET', '/api/admin/statistics', admin),
      { articles: 3, levels: [2, 0, 0, 0, 0, 1], pinned: 0, protected: 1, verified: 0, versions: 4, tags: 1 });

    const list = async (query: string) => call<InventoryPage>('GET', `/api/admin/articles?${query}`, admin);
    const { items, total } = await list('q=drives&sort=title&order=asc');
    assert.equal(total, 2);
    const { updatedAt } = items[0];
    assert.deepEqual(items[0], { id: secret.id, title: 'Secret drives', securityLevel: 5, pinned: false, protected: true, verified: false, version: 2, updatedBy: 'Moderator Two', updatedAt });
    assert.deepEqual((await list('level=5')).items.map(({ id }) => id), [secret.id]);
    assert.deepEqual((await list('protected=false&level=0')).items.map(({ title }) => title).sort(), ['Public bases', 'Warp drives']);
    const first = await list('limit=2&sort=createdAt&order=asc');
    assert.deepEqual([first.items[0].id, first.items.length, first.total], [open.id, 2, 3]);
    assert.equal((await list(`limit=2&sort=createdAt&order=asc&cursor=${first.nextCursor}`)).items[0].title, 'Public bases');

    for (const cookie of [undefined, editor, chief]) for (const url of ['/api/admin/statistics', '/api/admin/articles']) await call('GET', url, cookie, undefined, 401);
  });

  it('is open to the Admin while visitors may not read', async () => {
    const { call, admin, create } = await server();
    await create('Warp drives');
    await call('PUT', '/api/admin/settings', admin, { values: { 'access.allowPublicBrowsing': false } });
    assert.equal((await call<InventoryPage>('GET', '/api/admin/articles', admin)).total, 1);
  });
});
