import assert from 'node:assert/strict';
import { it } from 'node:test';
import { closedAfterTests } from '@agt/core/testing/server';
import { CSRF, PNG, createMember, createTestServer, memberCookie, multipart } from './helpers';

const CONTENT = { title: 'Warp drives', body: 'How to build a warp drive at home.', securityLevel: 0, tagIds: [] as string[], thumbnail: '' };
const start = closedAfterTests(createTestServer);

async function server() {
  const test = await start();
  await createMember(test, { securityLevel: 2 });
  await createMember(test, { username: 'moderator1', displayName: 'Moderator One', role: 'Moderator', securityLevel: 5 });
  const send = (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, cookie: string, payload?: object) =>
    test.app.inject({ method, url: `/api/member${url}`, headers: { ...CSRF, cookie }, ...(payload && { payload }) });
  const editor = await memberCookie(test, 'editor1');
  const moderator = await memberCookie(test, 'moderator1');
  const drafts = async (cookie: string) => (await send('GET', '/drafts', cookie)).json().items;
  return { test, send, editor, moderator, drafts };
}
const articleOf = ({ thumbnail: _thumbnail, ...input }: typeof CONTENT, draft?: object) => ({ ...input, thumbnailId: null, draft });

it('a draft becomes the article, and its image stays used', async () => {
  const { test, send, editor, drafts } = await server();
  const form = multipart({}, [{ name: 'file', fileName: 'map.png', contentType: 'image/png', data: PNG }]);
  const { id: imageId, url } = (await test.app.inject({ method: 'POST', url: '/api/member/uploads', headers: { ...CSRF, cookie: editor, ...form.headers }, payload: form.payload })).json();
  const content = { ...CONTENT, body: `![Map](${url})` };
  const { draft } = (await send('POST', '/drafts', editor, { content })).json();
  const isUsed = () => test.context.db.prepare('SELECT unused_since IS NULL FROM uploads WHERE id = ?').pluck().get(imageId) === 1;
  assert.ok(isUsed());
  // Nobody finds it in the list or the search.
  assert.equal((await test.app.inject({ url: '/api/articles', headers: { cookie: editor } })).json().items.length, 0);

  const refused = await send('POST', '/articles', editor, articleOf({ ...content, title: '' }, draft && { id: draft.id, version: 1 }));
  assert.equal(refused.statusCode, 400);
  assert.equal((await drafts(editor)).length, 1, 'a refused article leaves the draft');
  const created = await send('POST', '/articles', editor, articleOf(content, { id: draft.id, version: 1 }));
  assert.equal(created.statusCode, 201, created.body);
  assert.deepEqual(await drafts(editor), []);
  assert.ok(isUsed());

  const { article } = created.json();
  const target = { id: article.id, version: article.version };
  const change = (await send('POST', '/drafts', editor, { content: { ...content, title: 'Better' }, target })).json().draft;
  const stale = await send('PUT', `/articles/${article.id}`, editor, { ...articleOf({ ...content, title: 'Better' }, { id: change.id, version: 1 }), version: 9 });
  assert.equal(stale.json().error, 'article_changed');
  assert.equal((await drafts(editor)).length, 1);
  const saved = await send('PUT', `/articles/${article.id}`, editor, { ...articleOf({ ...content, title: 'Better' }, { id: change.id, version: 1 }), version: article.version });
  assert.equal(saved.json().article.title, 'Better', saved.body);
  assert.deepEqual(await drafts(editor), []);
});

it('only who may change an article has a draft of it, until it is deleted', async () => {
  const { send, editor, moderator, drafts } = await server();
  const create = async (level: number) => {
    const created = await send('POST', '/articles', moderator, articleOf({ ...CONTENT, securityLevel: level }));
    assert.equal(created.statusCode, 201, created.body);
    return created.json().article;
  };
  const [open, secret] = [await create(0), await create(5)];
  const draftOf = (article: { id: string; version: number }, cookie: string) => send('POST', '/drafts', cookie, { content: CONTENT, target: { id: article.id, version: article.version } });
  assert.equal((await draftOf(secret, editor)).statusCode, 404);
  const locked = (await send('POST', `/articles/${open.id}/protect`, moderator, { version: open.version })).json().article;
  assert.equal((await draftOf(locked, editor)).statusCode, 404);
  const unlocked = (await send('POST', `/articles/${open.id}/unprotect`, moderator, { version: locked.version })).json().article;
  assert.equal((await draftOf(unlocked, editor)).statusCode, 201);
  const gone = await send('DELETE', `/articles/${open.id}?version=${unlocked.version}`, moderator);
  assert.equal(gone.statusCode, 204, gone.body);
  assert.deepEqual(await drafts(editor), []);
});
