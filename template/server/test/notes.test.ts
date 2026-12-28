import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { closedAfterTests } from '@agt/core/testing/server';
import type { Note, NoteListItem, NotePage } from '../../src/lib/notes';
import { CSRF, PNG, createMember, createTestServer, memberCookie, multipart, setupAdmin } from './helpers';
import type { TestServer } from './helpers';

const INPUT = { title: 'Hello', body: 'The *first* note.' };

interface Request { method: 'POST' | 'PUT' | 'DELETE'; url?: string; cookie?: string; payload?: object }

/** Writes to the member routes of notes. */
const write = ({ app }: TestServer, { method, url = '', cookie, payload }: Request) =>
  app.inject({ method, url: `/api/member/notes${url}`, headers: { ...CSRF, ...(cookie ? { cookie } : {}) }, payload });

async function create(server: TestServer, cookie: string, payload: object = INPUT): Promise<Note> {
  const answer = await write(server, { method: 'POST', cookie, payload });
  assert.equal(answer.statusCode, 201, answer.body);
  return answer.json().note;
}

async function upload({ app }: TestServer, cookie: string): Promise<string> {
  const body = multipart({}, [{ name: 'file', fileName: 'map.png', contentType: 'image/png', data: PNG }]);
  const answer = await app.inject({ method: 'POST', url: '/api/member/uploads', headers: { ...CSRF, cookie, ...body.headers }, payload: body.payload });
  assert.equal(answer.statusCode, 201, answer.body);
  return answer.json().url;
}

const get = ({ app }: TestServer, url: string, cookie?: string) => app.inject({ method: 'GET', url, headers: cookie ? { cookie } : {} });

describe('notes', () => {
  const start = closedAfterTests(createTestServer);

  /** A server with an Editor and a Reader, both signed in. */
  async function server() {
    const test = await start();
    await createMember(test);
    await createMember(test, { username: 'reader1', displayName: 'Reader One', role: 'Reader' });
    return { test, editor: await memberCookie(test, 'editor1'), reader: await memberCookie(test, 'reader1') };
  }

  it('are written by Editors and read by everyone', async () => {
    const { test, editor } = await server();
    const note = await create(test, editor, { ...INPUT, title: '  Hello  ' });
    assert.equal(note.title, 'Hello');
    assert.equal(note.author.name, 'Editor One');
    const read = await get(test, `/api/notes/${note.id}`);
    assert.deepEqual(read.json(), note);
    const list = (await get(test, '/api/notes')).json() as NotePage;
    assert.deepEqual(list.items.map(({ id }) => id), [note.id]);
    assert.ok(!('body' in list.items[0]), 'the list leaves out the text');
  });

  it('cannot be written by a visitor, a Reader, the Admin, or without the CSRF header', async () => {
    const { test, editor, reader } = await server();
    const { id, version } = await create(test, editor);
    const admin = await setupAdmin(test);
    const writes: Request[] = [
      { method: 'POST', payload: INPUT },
      { method: 'PUT', url: `/${id}`, payload: { ...INPUT, version } },
      { method: 'DELETE', url: `/${id}?version=${version}` },
    ];
    for (const request of writes) {
      assert.equal((await write(test, request)).statusCode, 401, `${request.method} by a visitor`);
      assert.equal((await write(test, { ...request, cookie: admin })).statusCode, 401, `${request.method} by the Admin`);
      assert.equal((await write(test, { ...request, cookie: reader })).statusCode, 403, `${request.method} by a Reader`);
      const forged = await test.app.inject({ method: request.method, url: `/api/member/notes${request.url ?? ''}`, headers: { cookie: editor }, payload: request.payload });
      assert.equal(forged.json().error, 'csrf', `${request.method} without the header`);
    }
    assert.equal((await get(test, `/api/notes/${id}`)).json().version, version);
  });

  it('are changed and deleted only at the version they were read at', async () => {
    const { test, editor } = await server();
    const { id } = await create(test, editor);
    const changed = await write(test, { method: 'PUT', url: `/${id}`, cookie: editor, payload: { title: 'Second', body: 'New.', version: 1 } });
    assert.equal(changed.statusCode, 200, changed.body);
    assert.equal(changed.json().note.version, 2);

    const stale = await write(test, { method: 'PUT', url: `/${id}`, cookie: editor, payload: { title: 'Third', body: 'Lost.', version: 1 } });
    assert.equal(stale.statusCode, 409);
    assert.equal(stale.json().error, 'note_changed');
    assert.equal((await write(test, { method: 'DELETE', url: `/${id}?version=1`, cookie: editor })).statusCode, 409);
    assert.equal((await get(test, `/api/notes/${id}`)).json().title, 'Second');

    assert.equal((await write(test, { method: 'DELETE', url: `/${id}?version=2`, cookie: editor })).statusCode, 204);
    assert.equal((await get(test, `/api/notes/${id}`)).statusCode, 404);
  });

  it('need a title and a text within their limits', async () => {
    const { test, editor } = await server();
    const errors = async (payload: object) => {
      const answer = await write(test, { method: 'POST', cookie: editor, payload });
      assert.equal(answer.statusCode, 400);
      return answer.json().fields.map(({ field, code }: { field: string; code: string }) => `${field} ${code}`);
    };
    assert.deepEqual(await errors({ title: ' ', body: '\n' }), ['title required', 'body required']);
    assert.deepEqual(await errors({ title: 'a'.repeat(121), body: 'a'.repeat(20_001) }), ['title too_long', 'body too_long']);
  });

  it('are listed newest first, a page at a time', async () => {
    const { test, editor } = await server();
    for (let index = 0; index < 5; index += 1) await create(test, editor, { ...INPUT, title: `Note ${index}` });
    const seen: NoteListItem[] = [];
    let cursor: string | null = '';
    while (cursor !== null) {
      const page: NotePage = (await get(test, `/api/notes?limit=2${cursor && `&cursor=${cursor}`}`)).json();
      assert.ok(page.items.length <= 2);
      seen.push(...page.items);
      cursor = page.nextCursor;
    }
    assert.equal(new Set(seen.map(({ id }) => id)).size, 5);
    // Their IDs decide between notes of the same millisecond.
    const order = seen.map(({ createdAt, id }) => `${createdAt} ${id}`);
    assert.deepEqual(order, [...order].sort().reverse());
    assert.equal((await get(test, '/api/notes?cursor=nonsense')).statusCode, 400);
  });

  it('keep their author\'s name when the member is deleted', async () => {
    const { test, editor } = await server();
    const note = await create(test, editor);
    const cookie = await setupAdmin(test);
    const deleted = await test.app.inject({ method: 'DELETE', url: `/api/admin/members/${note.author.id}`, headers: { ...CSRF, cookie } });
    assert.equal(deleted.statusCode, 204, deleted.body);
    assert.deepEqual((await get(test, `/api/notes/${note.id}`)).json().author, { id: null, name: 'Editor One' });
  });

  it('make the images they show public, and take only their writer\'s own', async () => {
    const { test, editor } = await server();
    const image = await upload(test, editor);
    assert.equal((await get(test, image)).statusCode, 404, 'nobody else sees an image that nothing shows');

    await createMember(test, { username: 'editor2', displayName: 'Editor Two' });
    const other = await memberCookie(test, 'editor2');
    const stolen = await write(test, { method: 'POST', cookie: other, payload: { title: 'Mine', body: `![A map](${image})` } });
    assert.deepEqual(stolen.json().fields.map(({ field, code }: { field: string; code: string }) => [field, code]), [['body', 'not_allowed']]);

    const note = await create(test, editor, { title: 'Map', body: `![A map](${image})` });
    assert.equal((await get(test, image)).statusCode, 200);
    // Another Editor may keep it in a note that already shows it.
    const kept = await write(test, { method: 'PUT', url: `/${note.id}`, cookie: other, payload: { title: 'Map', body: `Here: ![A map](${image})`, version: 1 } });
    assert.equal(kept.statusCode, 200, kept.body);
    await write(test, { method: 'DELETE', url: `/${note.id}?version=2`, cookie: editor });
    assert.equal((await get(test, image)).statusCode, 404);
  });

  it('are audited without their text', async () => {
    const { test, editor } = await server();
    const { id } = await create(test, editor, { title: 'Audited', body: 'secret words' });
    await write(test, { method: 'PUT', url: `/${id}`, cookie: editor, payload: { title: 'Audited', body: 'other words', version: 1 } });
    const entries = (await get(test, '/api/admin/logs/audit', await setupAdmin(test))).body;
    assert.match(entries, /"targetType":"note"/);
    assert.match(entries, /"fields":\["body"\]/);
    assert.doesNotMatch(entries, /secret words|other words/);
  });

  it('come back with a backup', async () => {
    const { test, editor } = await server();
    const image = await upload(test, editor);
    const note = await create(test, editor, { title: 'Kept', body: `![A map](${image})` });
    const cookie = await setupAdmin(test);
    const backup = await test.app.inject({ method: 'GET', url: '/api/admin/backup', headers: { cookie } });
    assert.equal(backup.statusCode, 200, backup.body.slice(0, 200));
    assert.equal((await write(test, { method: 'DELETE', url: `/${note.id}?version=1`, cookie: editor })).statusCode, 204);

    const body = multipart({ action: 'restore' }, [{ name: 'backup', fileName: 'backup.zip', contentType: 'application/zip', data: backup.rawPayload }]);
    const restored = await test.app.inject({ method: 'POST', url: '/api/admin/restore', headers: { ...CSRF, cookie, ...body.headers }, payload: body.payload });
    assert.equal(restored.statusCode, 200, restored.body);
    assert.deepEqual((await get(test, `/api/notes/${note.id}`)).json(), note);
    assert.equal((await get(test, image)).statusCode, 200);
  });
});
