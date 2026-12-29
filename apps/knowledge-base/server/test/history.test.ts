import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { closedAfterTests } from '@agt/core/testing/server';
import type { Article, ArticleVersion, VersionPage } from '../../src/lib/articles';
import { thumbnailIdOf } from '../../src/lib/articles';
import type { Tag } from '../../src/lib/tags';
import { CSRF, createMember, createTestServer, memberCookie, setupAdmin } from './helpers';
import type { TestServer } from './helpers';

const TEXT = 'How to build a warp drive at home.';
const start = closedAfterTests(createTestServer);

async function server() {
  const test: TestServer = await start();
  await createMember(test, { securityLevel: 2 });
  await createMember(test, { username: 'moderator1', displayName: 'Moderator One', role: 'Moderator', securityLevel: 3 });
  await createMember(test, { username: 'moderator2', displayName: 'Moderator Two', role: 'Moderator', securityLevel: 5 });
  const cookies = { editor: await memberCookie(test, 'editor1'), moderator: await memberCookie(test, 'moderator1'), chief: await memberCookie(test, 'moderator2') };
  const call = async <Body>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, cookie?: string, payload?: object, status = 200): Promise<Body> => {
    const answer = await test.app.inject({ method, url, headers: { ...CSRF, ...(cookie ? { cookie } : {}) }, payload });
    assert.equal(answer.statusCode, status, answer.body);
    return answer.body ? answer.json() : undefined as Body;
  };
  return {
    test, call, ...cookies,
    create: async (cookie: string, payload: object) =>
      (await call<{ article: Article }>('POST', '/api/member/articles', cookie, { title: 'Warp drives', body: TEXT, securityLevel: 0, tagIds: [], thumbnailId: null, ...payload }, 201)).article,
    change: async (cookie: string, { id, title, body, securityLevel, tags, thumbnail, version }: Article, payload: object) =>
      (await call<{ article: Article }>('PUT', `/api/member/articles/${id}`, cookie, { title, body, securityLevel, tagIds: tags.map((tag) => tag.id), thumbnailId: thumbnailIdOf({ thumbnail }), version, ...payload })).article,
    versions: async (cookie: string, { id }: Article) =>
      (await call<VersionPage>('GET', `/api/member/articles/${id}/versions`, cookie)).items.map(({ version }) => version),
    restore: async (cookie: string, { id, version: current }: Article, version: number) =>
      (await call<{ article: Article }>('POST', `/api/member/articles/${id}/versions/${version}/restore`, cookie, { version: current })).article,
  };
}

describe('the history of an article', () => {
  it('has every version, newest first, a page at a time', async () => {
    const { test, call, editor, create, change } = await server();
    let article = await create(editor, {});
    for (const title of ['Second', 'Third']) article = await change(editor, article, { title });
    const url = `/api/member/articles/${article.id}/versions`;
    const first = await call<VersionPage>('GET', `${url}?limit=2`, editor);
    assert.deepEqual(first.items.map(({ version, title, current, updatedBy }) => [version, title, current, updatedBy]),
      [[3, 'Third', true, 'Editor One'], [2, 'Second', false, 'Editor One']]);
    assert.equal(first.nextCursor, 2);
    const next = await call<VersionPage>('GET', `${url}?limit=2&cursor=2`, editor);
    assert.deepEqual([next.items.map(({ title }) => title), next.nextCursor], [['Warp drives'], null]);
    assert.equal((await call<ArticleVersion>('GET', `${url}/1`, editor)).body, TEXT);
    await call('GET', `${url}/4`, editor, undefined, 404);
    await call('GET', `${url}/zero`, editor, undefined, 400);

    // Members only, also where the article is public.
    const admin = await setupAdmin(test);
    for (const cookie of [undefined, admin]) {
      await call('GET', url, cookie, undefined, 401);
      await call('GET', `${url}/1`, cookie, undefined, 401);
      await call('POST', `${url}/1/restore`, cookie, { version: 3 }, 401);
    }
  });

  it('shows and restores no version above the reader\'s level', async () => {
    const { call, editor, moderator, chief, create, change, versions, restore } = await server();
    let article = await create(chief, { body: 'The secret way to build a warp drive.', securityLevel: 4 });
    article = await change(chief, article, { body: TEXT, securityLevel: 3 });
    article = await change(chief, article, { securityLevel: 0 });
    assert.deepEqual([await versions(editor, article), await versions(moderator, article), await versions(chief, article)], [[3], [3, 2], [3, 2, 1]]);
    const url = `/api/member/articles/${article.id}/versions`;
    await call('GET', `${url}/2`, editor, undefined, 404);
    await call('GET', `${url}/1`, moderator, undefined, 404);
    await call('POST', `${url}/1/restore`, moderator, { version: 3 }, 404);

    article = await restore(chief, article, 1);
    assert.equal(article.securityLevel, 4);
    // The article itself is above them now, and so is all of its history.
    for (const cookie of [editor, moderator]) await call('GET', url, cookie, undefined, 404);
  });

  it('gives a version back to Moderators as a new one, with its tags, level and marks', async () => {
    const { test, call, editor, moderator, create, change, versions, restore } = await server();
    const tag = async (name: string) => (await call<{ tag: Tag }>('POST', '/api/member/tags', moderator, { name, color: '#ffb451' }, 201)).tag;
    const [kept, deleted] = [await tag('Kept'), await tag('Deleted')];
    const first = await create(editor, { tagIds: [deleted.id, kept.id], securityLevel: 1 });
    const { article: pinned } = await call<{ article: Article }>('POST', `/api/member/articles/${first.id}/pin`, moderator, { version: 1 });
    let article = await change(moderator, pinned, { title: 'Hyperdrives', body: 'Something else entirely, about hyperdrives.', tagIds: [], securityLevel: 2 });
    article = (await call<{ article: Article }>('POST', `/api/member/articles/${first.id}/unpin`, moderator, { version: 3 })).article;
    await call('DELETE', `/api/member/tags/${deleted.id}`, moderator, undefined, 204);

    const url = `/api/member/articles/${first.id}/versions/2/restore`;
    await call('POST', url, editor, { version: 4 }, 403);
    await call('POST', url, moderator, { version: 3 }, 409);
    const noHeader = await test.app.inject({ method: 'POST', url, headers: { cookie: moderator }, payload: { version: 4 } });
    assert.equal(noHeader.json().error, 'csrf');

    article = await restore(moderator, article, 2);
    assert.deepEqual([article.title, article.body, article.securityLevel, article.pinned, article.version, article.updatedBy, article.createdBy],
      ['Warp drives', TEXT, 1, true, 5, 'Moderator One', 'Editor One']);
    // A tag that has been deleted since does not come back.
    assert.deepEqual(article.tags, [kept]);
    assert.deepEqual(await versions(editor, article), [5, 4, 3, 2, 1]);
    // The search finds the article by its words again.
    const found = async (q: string) => (await call<{ total: number }>('GET', `/api/articles?q=${q}`, editor)).total;
    assert.deepEqual([await found('warp'), await found('hyperdrives')], [1, 0]);

    // Restoring the newest one changes nothing.
    assert.equal((await restore(moderator, article, 5)).version, 5);
    const entries = (await call<{ items: { operation: string; details: object }[] }>('GET', '/api/admin/logs/audit', await setupAdmin(test))).items;
    assert.ok(entries.some(({ details }) => JSON.stringify(details) === JSON.stringify({ title: 'Hyperdrives', restored: 2 })), JSON.stringify(entries.slice(0, 5)));
  });
});
