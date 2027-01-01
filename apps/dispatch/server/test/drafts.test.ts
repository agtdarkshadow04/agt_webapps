import assert from 'node:assert/strict';
import { it } from 'node:test';
import type { MemberRole } from '@agt/core/lib/members';
import { asOperationOwner } from '@agt/core/server/dataWrite';
import { closedAfterTests } from '@agt/core/testing/server';
import { utcToday } from '../../src/lib/articles';
import { deleteArticlePermanently, listCategories } from '../repository';
import { CSRF, PNG, createMember, createTestServer, memberCookie, multipart } from './helpers';

const start = closedAfterTests(createTestServer);

async function server() {
  const test = await start();
  const cookies: Record<string, string> = {};
  for (const [username, role] of [['reporter', 'Reporter'], ['editor', 'Editor'], ['chief', 'Chief Editor'], ['reader', 'Reader']] as [string, MemberRole][]) {
    await createMember(test, { username, displayName: `The ${username}`, role, securityLevel: 2 });
    cookies[username] = await memberCookie(test, username);
  }
  const send = (who: string, method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: object) =>
    test.app.inject({ method, url: `/api/member${url}`, headers: { ...CSRF, cookie: cookies[who] }, ...(payload && { payload }) });
  const ok = async (who: string, method: 'GET' | 'POST' | 'PUT', url: string, payload?: object) => {
    const response = await send(who, method, url, payload);
    assert.ok(response.statusCode < 300, response.body);
    const body = response.json();
    return body.article ?? body.draft ?? body;
  };
  const drafts = async (who: string) => (await ok(who, 'GET', '/drafts')).items;
  const categoryId = listCategories(test.context.db)[0].id;
  const fields = { title: 'A new nebula', summary: '', body: 'It is purple.', releaseDate: utcToday(), location: '', categoryId, suggestedLevel: 0 };
  const submitted = async () => {
    const draft = await ok('reporter', 'POST', '/articles', fields);
    return ok('reporter', 'POST', `/articles/${draft.id}/submit`, { version: draft.version });
  };
  const published = async () => {
    const article = await submitted();
    return ok('editor', 'POST', `/articles/${article.id}/approve`, { version: article.version, securityLevel: 0, releaseDate: utcToday(), categoryId, civilizationId: null, announce: false });
  };
  /** The form of the write page. */
  const content = { ...fields, civilizationId: '', coverUpload: '', coverUrl: '', coverAlt: '', securityLevel: 0, announce: false };
  const keep = (who: string, article: { id: string; version: number }, changes: object = {}) =>
    send(who, 'POST', '/drafts', { content: { ...content, ...changes }, target: { id: article.id, version: article.version } });
  return { test, cookies, send, ok, drafts, fields, content, submitted, published, keep };
}

it('an Editor\'s change is theirs alone until they save it', async () => {
  const { test, cookies, send, ok, drafts, fields, content, published, keep } = await server();
  const article = await published();
  const form = multipart({}, [{ name: 'file', fileName: 'map.png', contentType: 'image/png', data: PNG }]);
  const upload = (await test.app.inject({ method: 'POST', url: '/api/member/uploads', headers: { ...CSRF, cookie: cookies.editor, ...form.headers }, payload: form.payload })).json();
  const isUsed = () => test.context.db.prepare('SELECT unused_since IS NULL FROM uploads WHERE id = ?').pluck().get(upload.id) === 1;
  assert.equal(isUsed(), false);
  const cover = { body: 'It is green.', coverUpload: upload.url, coverAlt: 'A map' };
  const kept = await keep('editor', article, cover);
  assert.equal(kept.statusCode, 201, kept.body);
  assert.ok(isUsed(), 'a cover that only the draft shows');
  const { draft } = kept.json();

  // Neither readers nor other Editors learn of it.
  assert.equal((await test.app.inject({ url: `/api/articles/${article.id}` })).json().body, fields.body);
  const seen = await ok('chief', 'GET', `/articles/${article.id}`);
  assert.equal(seen.version, article.version);
  assert.equal(JSON.stringify(seen).includes('green'), false);
  assert.deepEqual(await drafts('chief'), []);
  assert.equal((await send('chief', 'GET', `/drafts/${draft.id}`)).statusCode, 404);
  assert.deepEqual((await ok('editor', 'GET', `/drafts/${draft.id}`)).content, { ...content, ...cover });

  const save = { ...fields, body: cover.body, coverUploadId: upload.id, coverAlt: cover.coverAlt, draft: { id: draft.id, version: draft.version } };
  const stale = await send('editor', 'PUT', `/articles/${article.id}`, { ...save, version: article.version + 1 });
  assert.equal(stale.json().error, 'conflict');
  assert.equal((await drafts('editor')).length, 1, 'a refused save leaves the draft');
  assert.equal((await ok('editor', 'PUT', `/articles/${article.id}`, { ...save, version: article.version })).body, cover.body);
  assert.deepEqual(await drafts('editor'), []);
  assert.ok(isUsed());
});

it('a save that changes nothing ends the draft too', async () => {
  const { ok, drafts, fields, published, keep } = await server();
  const article = await published();
  const { draft } = (await keep('editor', article)).json();
  const saved = await ok('editor', 'PUT', `/articles/${article.id}`, { ...fields, version: article.version, draft: { id: draft.id, version: draft.version } });
  assert.equal(saved.version, article.version);
  assert.deepEqual(await drafts('editor'), []);
});

it('a proposed edit that the Editors have changes only when its Reporter saves', async () => {
  const { ok, drafts, published, keep } = await server();
  const article = await published();
  const proposal = { title: 'A new nebula', summary: '', body: 'It is violet.', location: '' };
  const proposed = await ok('reporter', 'PUT', `/articles/${article.id}/revision`, { ...proposal, version: article.version });
  const waiting = await ok('reporter', 'POST', `/articles/${article.id}/revision/submit`, { revisionVersion: proposed.revision.version });
  const kept = await keep('reporter', waiting, { body: 'It is indigo.' });
  assert.equal(kept.statusCode, 201, kept.body);
  assert.equal((await ok('editor', 'GET', `/articles/${article.id}`)).revision.content.body, proposal.body);
  // The Editor may write meanwhile, though not save.
  assert.equal((await keep('editor', waiting)).statusCode, 201);

  const { id, version } = kept.json().draft;
  const saved = await ok('reporter', 'PUT', `/articles/${article.id}/revision`,
    { ...proposal, body: 'It is indigo.', version: waiting.version, revisionVersion: waiting.revision.version, draft: { id, version } });
  assert.equal(saved.revision.content.body, 'It is indigo.');
  assert.equal(saved.revision.status, 'submitted');
  assert.deepEqual(await drafts('reporter'), []);
});

it('only who may change an article has a draft of it, until it is gone for good', async () => {
  const { test, ok, drafts, submitted, published, keep } = await server();
  const waiting = await submitted();
  assert.equal((await keep('reader', waiting)).statusCode, 403);
  assert.equal((await keep('editor', waiting)).statusCode, 404, 'an Editor reviews it, but does not edit it');
  assert.equal((await keep('reporter', waiting)).statusCode, 201);

  const article = await published();
  assert.equal((await keep('chief', article)).statusCode, 201);
  const deleted = await ok('chief', 'POST', `/articles/${article.id}/delete`, { version: article.version });
  assert.equal((await keep('editor', deleted)).statusCode, 404);
  assert.equal((await drafts('chief')).length, 1, 'the article can still be restored');
  asOperationOwner(() => deleteArticlePermanently(test.context.db, article.id, null));
  assert.deepEqual(await drafts('chief'), []);
});
