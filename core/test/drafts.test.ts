import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, it } from 'node:test';
import { Type } from '@sinclair/typebox';
import type { FastifyInstance } from 'fastify';
import type { DraftItem } from '../lib/drafts';
import { buildApp } from '../server/app';
import type { AppDefinition } from '../server/app';
import { asOperationOwner } from '../server/dataWrite';
import { defineDrafts } from '../server/drafts';
import { deleteDraftsOf, finishDraft } from '../server/repository/drafts';
import { getUpload } from '../server/repository/uploads';
import { EXAMPLE } from './fixtures/exampleApp';
import type { ExampleContext } from './fixtures/exampleApp';
import { closeNotes, openNotes } from './fixtures/notesApp';

const PASSWORD = 'member password 1234';
/** The one note that may be changed. */
const NOTE = '00000000-0000-4000-8000-000000000001';
const WRITER: AppDefinition<ExampleContext> = {
  ...EXAMPLE,
  members: { roles: ['Reader', 'Writer'], securityLevels: true },
  onSettingsChange: undefined,
  images: { uploadRole: 'Writer', content: () => null, readable: () => null, unlink: () => undefined },
  drafts: defineDrafts({
    role: 'Writer',
    content: Type.Object({ title: Type.String(), images: Type.Array(Type.String()) }, { additionalProperties: false }),
    images: ({ images }) => images,
    mayChange: (_context: ExampleContext, _member, id) => id === NOTE,
    url: ({ id, targetId }) => `?write=${targetId ?? id}`,
  }),
};

const dir = mkdtempSync(path.join(tmpdir(), 'agt-drafts-'));
const open: { app: FastifyInstance; context: ExampleContext }[] = [];
after(async () => {
  for (const { app, context } of open) { await app.close(); closeNotes(context); }
  rmSync(dir, { recursive: true, force: true });
});

/** Ana and Ben write, Rea only reads. */
async function start() {
  const context: ExampleContext = { ...openNotes(path.join(dir, String(open.length))), setupPassword: 'temporary-setup-password', apiKey: null };
  const app = await buildApp(WRITER, context);
  open.push({ app, context });
  const send = (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, cookie = '', payload?: object, headers = {}) =>
    app.inject({ method, url, headers: { 'x-agt-request': '1', cookie, ...headers }, ...(payload && { payload }) });
  const cookieOf = (response: Awaited<ReturnType<typeof send>>) => String(response.headers['set-cookie']).split(';')[0];
  const admin = cookieOf(await send('POST', '/api/setup', '', { setupPassword: 'temporary-setup-password', username: 'admin', password: 'correct horse battery staple' }));
  const member = async (username: string, role: string) => {
    const created = await send('POST', '/api/admin/members', admin, { username, displayName: username, role, securityLevel: 1, password: PASSWORD });
    assert.equal(created.statusCode, 201, created.body);
    return { id: created.json().member.id as string, cookie: cookieOf(await send('POST', '/api/member/login', '', { username, password: PASSWORD, rememberMe: false })) };
  };
  const [ana, ben, rea] = [await member('ana', 'Writer'), await member('ben', 'Writer'), await member('rea', 'Reader')];
  const create = async (cookie: string, title: string, images: string[] = [], target?: object): Promise<DraftItem> => {
    const response = await send('POST', '/api/member/drafts', cookie, { content: { title, images }, ...(target && { target }) });
    assert.equal(response.statusCode, 201, response.body);
    return response.json().draft;
  };
  const list = async (cookie: string, query = '') => (await send('GET', `/api/member/drafts${query}`, cookie)).json().items as DraftItem[];
  const upload = async (cookie: string) => {
    const png = Buffer.alloc(33);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 1, 0, 0, 0, 1]).copy(png);
    const response = await send('POST', '/api/member/uploads', cookie, Buffer.concat([
      Buffer.from('--x\r\nContent-Disposition: form-data; name="file"; filename="a.png"\r\nContent-Type: image/png\r\n\r\n'), png, Buffer.from('\r\n--x--\r\n'),
    ]), { 'content-type': 'multipart/form-data; boundary=x' });
    assert.equal(response.statusCode, 201, response.body);
    return response.json() as { id: string; url: string };
  };
  const isUsed = (id: string) => getUpload(context.db, id)!.unusedSince === null;
  return { context, send, admin, ana, ben, rea, create, list, upload, isUsed };
}

it('only its writer finds a draft, and only those who write have any', async () => {
  const { send, admin, ana, ben, rea, create, list } = await start();
  const draft = await create(ana.cookie, 'Secret');
  const url = `/api/member/drafts/${draft.id}`;
  assert.deepEqual((await send('GET', url, ana.cookie)).json(), { ...draft, content: { title: 'Secret', images: [] } });
  assert.deepEqual(await list(ben.cookie), []);
  const body = { content: { title: 'Mine', images: [] }, version: 1 };
  for (const [cookie, status] of [[ben.cookie, 404], [rea.cookie, 403], [admin, 401], ['', 401]] as const) {
    assert.deepEqual([
      (await send('GET', url, cookie)).statusCode, (await send('PUT', url, cookie, body)).statusCode, (await send('DELETE', url, cookie)).statusCode,
    ], [status, status, status]);
  }
  assert.equal((await send('GET', '/api/member/drafts', rea.cookie)).statusCode, 403);
  assert.equal((await send('PUT', url, ana.cookie, body, { 'x-agt-request': '' })).statusCode, 403, 'CSRF');
  assert.equal((await send('GET', '/api/member/drafts/nothing', ana.cookie)).statusCode, 404);
});

it('two windows never overwrite each other', async () => {
  const { send, ana, create, list } = await start();
  const draft = await create(ana.cookie, 'One');
  const put = (version: number, title: string) => send('PUT', `/api/member/drafts/${draft.id}`, ana.cookie, { content: { title, images: [] }, version });
  const saved = await put(1, 'Two');
  assert.equal(saved.json().draft.version, 2, saved.body);
  const late = await put(1, 'Three');
  assert.deepEqual([late.statusCode, late.json().error], [409, 'draft_changed']);
  assert.equal((await list(ana.cookie))[0].title, 'Two');
  assert.equal((await send('DELETE', `/api/member/drafts/${draft.id}`, ana.cookie)).statusCode, 204);
  assert.equal((await put(2, 'Four')).statusCode, 404);
});

it('a member has any number of new ones, and one for each content that they may change', async () => {
  const { context, send, ana, ben, create, list } = await start();
  await create(ana.cookie, 'First');
  await create(ana.cookie, 'Second');
  const change = await create(ana.cookie, 'Change', [], { id: NOTE, version: 3 });
  assert.deepEqual(change.target, { id: NOTE, version: 3 });
  await create(ben.cookie, 'Ben\'s', [], { id: NOTE, version: 3 });
  assert.equal((await list(ana.cookie)).length, 3);
  assert.deepEqual((await list(ana.cookie, `?targetId=${NOTE}`)).map(({ title }) => title), ['Change']);
  const again = (target: object) => send('POST', '/api/member/drafts', ana.cookie, { content: { title: '', images: [] }, target });
  assert.equal((await again({ id: NOTE, version: 3 })).json().error, 'draft_changed');
  assert.equal((await again({ id: NOTE.replace(/1$/, '2'), version: 1 })).statusCode, 404);
  const put = (target?: object) => send('PUT', `/api/member/drafts/${change.id}`, ana.cookie, { content: { title: 'Change', images: [] }, version: 1, ...(target && { target }) });
  assert.equal((await put()).statusCode, 400, 'it stays with what it changes');
  assert.equal((await put({ id: NOTE, version: 4 })).json().draft.target.version, 4);
  asOperationOwner(() => deleteDraftsOf(context.db, NOTE));
  assert.deepEqual([(await list(ana.cookie)).length, (await list(ben.cookie)).length], [2, 0]);
});

it('the app\'s write ends the draft that it has, not one that was saved since', async () => {
  const { context, ana, ben, create, list } = await start();
  const draft = await create(ana.cookie, 'Done');
  asOperationOwner(() => finishDraft(context.db, { id: draft.id, version: 2 }, ana.id));
  asOperationOwner(() => finishDraft(context.db, draft, ben.id));
  assert.equal((await list(ana.cookie)).length, 1);
  asOperationOwner(() => finishDraft(context.db, draft, ana.id));
  assert.equal((await list(ana.cookie)).length, 0);
});

it('keeps its writer\'s images, and opens none to anybody', async () => {
  const { send, admin, ana, ben, create, upload, isUsed } = await start();
  const [own, other] = [await upload(ana.cookie), await upload(ben.cookie)];
  const draft = await create(ana.cookie, 'With images', [own.id, other.id, 'unknown']);
  assert.deepEqual([isUsed(own.id), isUsed(other.id)], [true, false], 'nobody keeps another member\'s image');
  for (const [url, cookie, status] of [[own.url, ana.cookie, 200], [own.url, ben.cookie, 404], [own.url, '', 404], [other.url, ana.cookie, 404]] as const) {
    assert.equal((await send('GET', url, cookie)).statusCode, status);
  }
  const [mine] = (await send('GET', '/api/member/images', ana.cookie)).json().items;
  assert.deepEqual([mine.uses[0].title, mine.uses[0].url], ['With images', `?write=${draft.id}`]);
  const images = (await send('GET', '/api/admin/images', admin)).json().items as { id: string; uses: { title: string; url: null; targetType: string }[] }[];
  const [use] = images.find(({ id }) => id === own.id)!.uses;
  assert.deepEqual([use.targetType, use.title, use.url], ['draft', '', null], 'the Admin learns only that there is a draft');
  await send('DELETE', `/api/member/drafts/${draft.id}`, ana.cookie);
  assert.equal(isUsed(own.id), false);
  await create(ana.cookie, 'Again', [own.id]);
  assert.equal((await send('DELETE', `/api/member/images/${own.id}`, ana.cookie)).statusCode, 204, 'the writer may delete it');
});

it('goes with its writer, and no log says what is in it', async () => {
  const { context, send, admin, ana, create, upload, isUsed } = await start();
  const image = await upload(ana.cookie);
  const draft = await create(ana.cookie, 'Very secret', [image.id]);
  assert.equal((await send('DELETE', `/api/admin/members/${ana.id}`, admin)).statusCode, 204);
  assert.equal(context.db.prepare('SELECT count(*) FROM drafts').pluck().get(), 0);
  assert.equal(isUsed(image.id), false);
  const audit = (await send('GET', '/api/admin/logs/audit', admin)).body;
  assert.ok(audit.includes(draft.id));
  assert.ok(!audit.includes('Very secret'));
});
