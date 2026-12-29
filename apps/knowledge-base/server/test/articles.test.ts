import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { closedAfterTests } from '@agt/core/testing/server';
import type { ArticlePage } from '../../src/lib/articleList';
import { FLAG_ACTIONS, thumbnailIdOf } from '../../src/lib/articles';
import type { Article, FlagAction } from '../../src/lib/articles';
import { CSRF, PNG, createMember, createTestServer, memberCookie, multipart, setupAdmin } from './helpers';
import type { TestServer } from './helpers';

const INPUT = { title: 'Warp drives', body: 'How to *build* a warp drive at home.', securityLevel: 0, tagIds: [] as string[], thumbnailId: null as string | null };

interface Request { method: 'POST' | 'PUT' | 'DELETE'; url?: string; cookie?: string; payload?: object }

/** Writes to the member routes of articles. */
const write = ({ app }: TestServer, { method, url = '', cookie, payload }: Request) =>
  app.inject({ method, url: `/api/member/articles${url}`, headers: { ...CSRF, ...(cookie ? { cookie } : {}) }, payload });

async function create(server: TestServer, cookie: string, payload: object = {}): Promise<Article> {
  const answer = await write(server, { method: 'POST', cookie, payload: { ...INPUT, ...payload } });
  assert.equal(answer.statusCode, 201, answer.body);
  return answer.json().article;
}

async function change(server: TestServer, cookie: string, before: Article, payload: object): Promise<Article> {
  const { title, body, securityLevel, tags, thumbnail, version } = before;
  const answer = await write(server, { method: 'PUT', url: `/${before.id}`, cookie, payload: { title, body, securityLevel, tagIds: tags.map((tag) => tag.id), thumbnailId: thumbnailIdOf({ thumbnail }), version, ...payload } });
  assert.equal(answer.statusCode, 200, answer.body);
  return answer.json().article;
}

async function flag(server: TestServer, cookie: string, { id, version }: Article, action: FlagAction): Promise<Article> {
  const answer = await write(server, { method: 'POST', url: `/${id}/${action}`, cookie, payload: { version } });
  assert.equal(answer.statusCode, 200, answer.body);
  return answer.json().article;
}

async function upload({ app }: TestServer, cookie: string): Promise<string> {
  const body = multipart({}, [{ name: 'file', fileName: 'map.png', contentType: 'image/png', data: PNG }]);
  const answer = await app.inject({ method: 'POST', url: '/api/member/uploads', headers: { ...CSRF, cookie, ...body.headers }, payload: body.payload });
  assert.equal(answer.statusCode, 201, answer.body);
  return answer.json().url;
}

const get = ({ app }: TestServer, url: string, cookie?: string) => app.inject({ method: 'GET', url, headers: cookie ? { cookie } : {} });

async function list(server: TestServer, query = '', cookie?: string): Promise<ArticlePage> {
  const answer = await get(server, `/api/articles${query}`, cookie);
  assert.equal(answer.statusCode, 200, answer.body);
  return answer.json();
}
const titles = (page: ArticlePage) => page.items.map(({ title }) => title);

const settings = async (server: TestServer, cookie: string, values: object) => {
  const answer = await server.app.inject({ method: 'PUT', url: '/api/admin/settings', headers: { ...CSRF, cookie }, payload: { values } });
  assert.equal(answer.statusCode, 200, answer.body);
};

describe('articles', () => {
  const start = closedAfterTests(createTestServer);

  /** A server with an Editor of level 2 and a Moderator of level 5, both signed in. */
  async function server() {
    const test = await start();
    await createMember(test, { securityLevel: 2 });
    await createMember(test, { username: 'moderator1', displayName: 'Moderator One', role: 'Moderator', securityLevel: 5 });
    return { test, editor: await memberCookie(test, 'editor1'), moderator: await memberCookie(test, 'moderator1') };
  }

  it('are written by Editors, and answers name people without their IDs', async () => {
    const { test, editor } = await server();
    const article = await create(test, editor, { title: '  Warp drives  ' });
    assert.equal(article.title, 'Warp drives');
    assert.equal(article.createdBy, 'Editor One');
    assert.deepEqual((await get(test, `/api/articles/${article.id}`)).json(), article);
    const [item] = (await list(test)).items;
    assert.equal(item.excerpt, 'How to build a warp drive at home.');
    assert.ok(!('body' in item), 'the list leaves out the text');
  });

  it('are read only up to the reader\'s level, and one above it is not found', async () => {
    const { test, editor, moderator } = await server();
    const byLevel = new Map<number, Article>();
    for (const securityLevel of [0, 1, 2, 3, 5]) byLevel.set(securityLevel, await create(test, moderator, { title: `Level ${securityLevel}`, securityLevel }));
    for (const [cookie, level] of [[undefined, 0], [editor, 2], [moderator, 5]] as const) {
      const readable = [...byLevel.keys()].filter((articleLevel) => articleLevel <= level);
      const page = await list(test, '?sort=title&order=asc', cookie);
      assert.deepEqual(titles(page), readable.map((articleLevel) => `Level ${articleLevel}`));
      assert.equal(page.total, readable.length);
      assert.equal((await list(test, '?q=level', cookie)).total, readable.length, 'a search counts no hidden ones');
      for (const [articleLevel, { id }] of byLevel) {
        assert.equal((await get(test, `/api/articles/${id}`, cookie)).statusCode, articleLevel <= level ? 200 : 404);
      }
    }
    // Writing says no more than reading: not even that the article exists.
    const { id, version } = byLevel.get(3)!;
    assert.equal((await write(test, { method: 'PUT', url: `/${id}`, cookie: editor, payload: { ...INPUT, version } })).statusCode, 404);
  });

  it('get no level above their writer\'s own', async () => {
    const { test, editor } = await server();
    const answer = await write(test, { method: 'POST', cookie: editor, payload: { ...INPUT, securityLevel: 3 } });
    assert.equal(answer.statusCode, 400);
    assert.deepEqual(answer.json().fields.map(({ field, code }: { field: string; code: string }) => [field, code]), [['securityLevel', 'not_allowed']]);
  });

  it('are closed to visitors while public browsing is off, with their images', async () => {
    const { test, editor } = await server();
    const image = await upload(test, editor);
    const { id } = await create(test, editor, { body: `A map of the core: ![Map](${image})` });
    assert.equal((await get(test, image)).statusCode, 200);
    await settings(test, await setupAdmin(test), { 'access.allowPublicBrowsing': false });
    for (const url of ['/api/articles', `/api/articles/${id}`]) {
      assert.equal((await get(test, url)).json().error, 'public_browsing_closed', url);
      assert.equal((await get(test, url, editor)).statusCode, 200, url);
    }
    assert.equal((await get(test, image)).statusCode, 404);
    assert.equal((await get(test, image, editor)).statusCode, 200);
    assert.equal((await get(test, '/api/settings/public')).json().publicBrowsing, false);
  });

  it('cannot be written by a visitor, the Admin, or without the CSRF header, nor moderated by an Editor', async () => {
    const { test, editor } = await server();
    const { id, version } = await create(test, editor);
    const admin = await setupAdmin(test);
    const moderation: Request[] = [
      ...(Object.keys(FLAG_ACTIONS) as FlagAction[]).map((action): Request => ({ method: 'POST', url: `/${id}/${action}`, payload: { version } })),
      { method: 'DELETE', url: `/${id}?version=${version}` },
    ];
    for (const request of [{ method: 'POST', payload: INPUT }, { method: 'PUT', url: `/${id}`, payload: { ...INPUT, version } }, ...moderation] as Request[]) {
      const name = `${request.method} ${request.url ?? ''}`;
      assert.equal((await write(test, request)).statusCode, 401, `${name} by a visitor`);
      assert.equal((await write(test, { ...request, cookie: admin })).statusCode, 401, `${name} by the Admin`);
      const forged = await test.app.inject({ method: request.method, url: `/api/member/articles${request.url ?? ''}`, headers: { cookie: editor }, payload: request.payload });
      assert.equal(forged.json().error, 'csrf', `${name} without the header`);
    }
    for (const request of moderation) assert.equal((await write(test, { ...request, cookie: editor })).statusCode, 403, `${request.url} by an Editor`);
    assert.equal((await get(test, `/api/articles/${id}`)).json().version, version);
  });

  it('are pinned, protected and verified by Moderators, each as a new version', async () => {
    const { test, editor, moderator } = await server();
    let article = await create(test, editor);
    for (const action of Object.keys(FLAG_ACTIONS) as FlagAction[]) {
      const before = article.version;
      article = await flag(test, moderator, article, action);
      assert.equal(article[FLAG_ACTIONS[action].flag], FLAG_ACTIONS[action].value, action);
      assert.equal(article.version, before + 1, action);
      assert.equal((await flag(test, moderator, article, action)).version, article.version, `${action} again changes nothing`);
    }
    assert.equal(article.updatedBy, 'Moderator One');
    assert.equal(article.createdBy, 'Editor One');
  });

  it('are edited only by Moderators while protected', async () => {
    const { test, editor, moderator } = await server();
    const article = await flag(test, moderator, await create(test, editor), 'protect');
    const refused = await write(test, { method: 'PUT', url: `/${article.id}`, cookie: editor, payload: { ...INPUT, title: 'Mine', version: article.version } });
    assert.equal(refused.statusCode, 403);
    const changed = await change(test, moderator, article, { title: 'Corrected' });
    assert.equal(changed.protected, true, 'an edit keeps what Moderators have set');
    const free = await flag(test, moderator, changed, 'unprotect');
    assert.equal((await change(test, editor, free, { title: 'Mine' })).title, 'Mine');
  });

  it('are changed, moderated and deleted only at the version they were read at', async () => {
    const { test, editor, moderator } = await server();
    const first = await create(test, editor);
    const second = await change(test, editor, first, { title: 'Second' });
    assert.equal(second.version, 2);
    assert.equal((await change(test, editor, second, {})).version, 2, 'saving what is there makes no version');
    for (const request of [
      { method: 'PUT', url: `/${first.id}`, payload: { ...INPUT, title: 'Lost', version: 1 } },
      { method: 'POST', url: `/${first.id}/pin`, payload: { version: 1 } },
      { method: 'DELETE', url: `/${first.id}?version=1` },
    ] as Request[]) {
      const stale = await write(test, { ...request, cookie: moderator });
      assert.equal(stale.statusCode, 409, request.method);
      assert.equal(stale.json().error, 'article_changed');
    }
    assert.deepEqual((await get(test, `/api/articles/${first.id}`)).json(), second);
    assert.equal((await write(test, { method: 'DELETE', url: `/${first.id}?version=2`, cookie: moderator })).statusCode, 204);
    assert.equal((await get(test, `/api/articles/${first.id}`)).statusCode, 404);
    assert.equal((await list(test, '?q=second')).total, 0, 'the search forgets it too');
  });

  it('need a title and a text within their limits', async () => {
    const { test, editor } = await server();
    const errors = async (payload: object) => {
      const answer = await write(test, { method: 'POST', cookie: editor, payload: { ...INPUT, ...payload } });
      assert.equal(answer.statusCode, 400);
      return answer.json().fields.map(({ field, code }: { field: string; code: string }) => `${field} ${code}`);
    };
    assert.deepEqual(await errors({ title: ' ', body: '\n' }), ['title required', 'body required']);
    assert.deepEqual(await errors({ title: 'ab', body: 'a'.repeat(19) }), ['title too_short', 'body too_short']);
    assert.deepEqual(await errors({ title: 'a'.repeat(181), body: 'a'.repeat(250_001) }), ['title too_long', 'body too_long']);
    assert.equal((await create(test, editor, { title: 'a'.repeat(180), body: 'é'.repeat(250_000) })).version, 1);
  });

  it('are found by the start of every word, a word in the title counting more', async () => {
    const { test, editor, moderator } = await server();
    await create(test, editor, { title: 'Fuel', body: 'Hyperdrive fuel, and then some more about hyperdrive fuel.' });
    const best = await create(test, editor, { title: 'Hyperdrive', body: 'All about travelling between the stars.' });
    const pinned = await create(test, editor, { title: 'Bases', body: 'A base needs no hyperdrive, but it does need a teleporter.' });
    await flag(test, moderator, pinned, 'pin');
    const found = await list(test, '?q=hyperd');
    assert.equal(found.items[0].id, best.id, 'the best match, before the pinned one');
    assert.equal(found.total, 3);
    assert.deepEqual(titles(await list(test, '?q=fuel%20hyper')), ['Fuel']);
    assert.equal((await list(test, '?q=hyper&sort=title&order=asc')).items[0].id, pinned.id, 'any other order puts pinned ones first');
    for (const q of ['"', 'AND', '*', 'title:', '-- )']) await list(test, `?q=${encodeURIComponent(q)}`);
    assert.equal((await list(test, `?q=${encodeURIComponent('*')}`)).total, 0, 'a search for a sign finds nothing');

    await change(test, editor, best, { title: 'Star travel' });
    assert.ok(!titles(await list(test, '?q=hyperdrive')).includes('Star travel'), 'the search knows the new title');
  });

  it('are listed a page at a time in every order, pinned ones first', async () => {
    const { test, editor, moderator } = await server();
    const names = ['delta', 'Alpha', 'charlie', 'Bravo', 'echo'];
    const articles = [];
    for (const name of names) articles.push(await create(test, editor, { title: `${name} hyperdrive` }));
    await flag(test, moderator, articles[4], 'pin');

    async function all(query: string): Promise<string[]> {
      const seen: string[] = [];
      let cursor: string | null = null;
      do {
        const page: ArticlePage = await list(test, `?limit=2${query}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
        assert.ok(page.items.length <= 2);
        assert.equal(page.total, 5);
        seen.push(...titles(page).map((title) => title.split(' ')[0]));
        cursor = page.nextCursor;
      } while (cursor);
      return seen;
    }
    assert.deepEqual(await all('&sort=title&order=asc'), ['echo', 'Alpha', 'Bravo', 'charlie', 'delta']);
    assert.deepEqual(await all('&sort=title&order=desc'), ['echo', 'delta', 'charlie', 'Bravo', 'Alpha']);
    for (const query of ['', '&sort=updatedAt&order=asc', '&sort=createdAt&order=asc', '&sort=createdAt&order=desc', '&q=hyperdrive']) {
      const seen = await all(query);
      assert.deepEqual([...seen].sort(), [...names].sort(), `${query} shows each article once`);
      if (!query.includes('q=')) assert.equal(seen[0], 'echo', query);
    }
  });

  it('refuse an order that is not one of the list\'s, and a cursor of another order', async () => {
    const { test, editor } = await server();
    for (let index = 0; index < 3; index += 1) await create(test, editor);
    const { nextCursor } = await list(test, '?limit=1&sort=title&order=asc');
    for (const query of ['sort=relevance&order=desc', 'q=warp&sort=relevance&order=asc', 'sort=title', 'order=asc', 'sort=body&order=asc', 'cursor=nonsense',
      `sort=title&order=desc&cursor=${encodeURIComponent(nextCursor!)}`]) {
      assert.equal((await get(test, `/api/articles?${query}`)).statusCode, 400, query);
    }
  });

  it('keep the names of deleted members', async () => {
    const { test, editor } = await server();
    const { id } = await create(test, editor);
    const cookie = await setupAdmin(test);
    const members = (await get(test, '/api/admin/members', cookie)).json().items as { id: string; displayName: string }[];
    const member = members.find(({ displayName }) => displayName === 'Editor One')!;
    const deleted = await test.app.inject({ method: 'DELETE', url: `/api/admin/members/${member.id}`, headers: { ...CSRF, cookie } });
    assert.equal(deleted.statusCode, 204, deleted.body);
    const article = (await get(test, `/api/articles/${id}`)).json();
    assert.deepEqual([article.createdBy, article.updatedBy], ['Editor One', 'Editor One']);
  });

  it('are audited without their text', async () => {
    const { test, editor, moderator } = await server();
    const article = await create(test, editor, { body: 'secret words, twenty and more' });
    await flag(test, moderator, await change(test, editor, article, { body: 'other words, twenty and more' }), 'pin');
    const entries = (await get(test, '/api/admin/logs/audit', await setupAdmin(test))).body;
    assert.match(entries, /"targetType":"article"/);
    assert.match(entries, /"fields":\["body"\]/);
    assert.doesNotMatch(entries, /secret words|other words/);
  });

  it('come back with a backup, with their images', async () => {
    const { test, editor, moderator } = await server();
    const image = await upload(test, editor);
    const article = await create(test, editor, { title: 'Kept', body: `A map of the core: ![Map](${image})` });
    const cookie = await setupAdmin(test);
    const backup = await test.app.inject({ method: 'GET', url: '/api/admin/backup', headers: { cookie } });
    assert.equal(backup.statusCode, 200, backup.body.slice(0, 200));
    assert.equal((await write(test, { method: 'DELETE', url: `/${article.id}?version=1`, cookie: moderator })).statusCode, 204);
    assert.equal((await get(test, image)).statusCode, 404);

    const body = multipart({ action: 'restore' }, [{ name: 'backup', fileName: 'backup.zip', contentType: 'application/zip', data: backup.rawPayload }]);
    const restored = await test.app.inject({ method: 'POST', url: '/api/admin/restore', headers: { ...CSRF, cookie, ...body.headers }, payload: body.payload });
    assert.equal(restored.statusCode, 200, restored.body);
    assert.deepEqual((await get(test, `/api/articles/${article.id}`)).json(), article);
    assert.equal((await list(test, '?q=kept')).total, 1);
    assert.equal((await get(test, image)).statusCode, 200);
  });
});

describe('the images of an article', () => {
  const start = closedAfterTests(createTestServer);

  async function server() {
    const test = await start();
    await createMember(test, { securityLevel: 2 });
    await createMember(test, { username: 'editor2', displayName: 'Editor Two', securityLevel: 2 });
    await createMember(test, { username: 'moderator1', displayName: 'Moderator One', role: 'Moderator', securityLevel: 5 });
    return { test, editor: await memberCookie(test, 'editor1'), other: await memberCookie(test, 'editor2'), moderator: await memberCookie(test, 'moderator1') };
  }
  const showing = (image: string) => `A map of the galaxy's core: ![Map](${image})`;
  const statuses = async (test: TestServer, image: string, cookies: (string | undefined)[]) =>
    Promise.all(cookies.map(async (cookie) => (await get(test, image, cookie)).statusCode));

  it('are read by whoever reads the article, and before that by their uploader only', async () => {
    const { test, editor, other, moderator } = await server();
    const image = await upload(test, moderator);
    assert.deepEqual(await statuses(test, image, [undefined, editor, moderator]), [404, 404, 200]);
    let article = await create(test, moderator, { body: showing(image), securityLevel: 3 });
    assert.deepEqual(await statuses(test, image, [undefined, editor]), [404, 404]);
    article = await change(test, moderator, article, { securityLevel: 2 });
    assert.deepEqual(await statuses(test, image, [undefined, editor, other]), [404, 200, 200]);
    await change(test, moderator, article, { securityLevel: 0 });
    assert.deepEqual(await statuses(test, image, [undefined]), [200]);
  });

  it('stay with the earlier versions, for members who may read those', async () => {
    const { test, editor, moderator } = await server();
    const image = await upload(test, moderator);
    const secret = await upload(test, moderator);
    // Shown at level 3 only, then replaced at level 0 by an image that is replaced in turn.
    let article = await create(test, moderator, { body: showing(secret), securityLevel: 3 });
    article = await change(test, moderator, article, { body: showing(image), securityLevel: 0 });
    article = await change(test, moderator, article, { body: 'There is no map here any more.' });
    assert.deepEqual(await statuses(test, image, [undefined, editor, moderator]), [404, 200, 200]);
    assert.deepEqual(await statuses(test, secret, [undefined, editor, moderator]), [404, 404, 200]);

    // Once the article itself is above a reader, so is all of its history.
    article = await change(test, moderator, article, { securityLevel: 4 });
    assert.deepEqual(await statuses(test, image, [editor]), [404]);
    assert.equal((await write(test, { method: 'DELETE', url: `/${article.id}?version=${article.version}`, cookie: moderator })).statusCode, 204);
    const unused = (await get(test, '/api/member/images', moderator)).json().items as { uses: unknown[] }[];
    assert.deepEqual(unused.map(({ uses }) => uses.length), [0, 0]);
  });

  it('are their writer\'s own, or already in a version the writer may read', async () => {
    const { test, editor, other, moderator } = await server();
    const image = await upload(test, editor);
    const refused = async (request: Request) => {
      const answer = await write(test, request);
      assert.equal(answer.statusCode, 400, answer.body);
      assert.deepEqual(answer.json().fields.map(({ field, code }: { field: string; code: string }) => [field, code]), [['body', 'not_allowed']]);
    };
    await refused({ method: 'POST', cookie: other, payload: { ...INPUT, body: showing(image) } });

    let article = await create(test, editor, { body: showing(image) });
    article = await change(test, other, article, { body: `${showing(image)} And more.` });
    article = await change(test, other, article, { body: 'There is no map here any more.' });
    article = await change(test, other, article, { body: showing(image) });

    // An image of an earlier version above the writer's level is none that they may show to others.
    const secret = await upload(test, moderator);
    let guarded = await create(test, moderator, { body: showing(secret), securityLevel: 4 });
    guarded = await change(test, moderator, guarded, { body: 'There is no map here any more.', securityLevel: 0 });
    await refused({ method: 'PUT', url: `/${guarded.id}`, cookie: editor, payload: { ...INPUT, body: showing(secret), version: guarded.version } });
  });

  it('can be its thumbnail, which follows the same rules', async () => {
    const { test, editor, other, moderator } = await server();
    const admin = await setupAdmin(test);
    const [image, second] = [await upload(test, moderator), await upload(test, moderator)];
    const idOf = (thumbnail: string) => thumbnailIdOf({ thumbnail });
    let article = await create(test, moderator, { thumbnailId: idOf(image), securityLevel: 3 });
    assert.equal(article.thumbnail, image);
    assert.deepEqual(await statuses(test, image, [undefined, editor, moderator]), [404, 404, 200]);

    article = await change(test, moderator, article, { thumbnailId: idOf(second), securityLevel: 0 });
    assert.equal((await list(test)).items[0].thumbnail, second);
    assert.deepEqual(await statuses(test, second, [undefined]), [200]);
    // The first one is only in the history now, at level 3.
    assert.deepEqual(await statuses(test, image, [undefined, editor, moderator]), [404, 404, 200]);

    // Nobody takes an image they may not see, nor one that does not exist.
    const own = await upload(test, other);
    for (const [cookie, thumbnailId] of [[other, idOf(image)], [editor, idOf(own)], [editor, crypto.randomUUID()], [editor, 'x']] as const) {
      const answer = await write(test, { method: 'PUT', url: `/${article.id}`, cookie, payload: { ...INPUT, version: article.version, thumbnailId } });
      assert.equal(answer.statusCode, 400);
      assert.deepEqual(answer.json().fields.map((field: { field: string; code: string }) => [field.field, field.code]), [['thumbnailId', 'not_allowed']]);
    }

    // Restoring a version brings its thumbnail back; without one, the article has none again.
    article = await change(test, editor, article, { thumbnailId: null });
    assert.equal(article.thumbnail, null);
    const restored = await write(test, { method: 'POST', url: `/${article.id}/versions/2/restore`, cookie: moderator, payload: { version: article.version } });
    article = restored.json().article;
    assert.equal(article.thumbnail, second);

    // Once the Admin has deleted the image, the article simply has no thumbnail, and can still be changed.
    const deleted = await test.app.inject({ method: 'DELETE', url: `/api/admin/images/${idOf(second)}`, headers: { ...CSRF, cookie: admin } });
    assert.equal(deleted.statusCode, 204, deleted.body);
    article = (await get(test, `/api/articles/${article.id}`)).json();
    assert.equal(article.thumbnail, null);
    assert.equal((await change(test, editor, article, { title: 'Without its image' })).title, 'Without its image');
  });
});
