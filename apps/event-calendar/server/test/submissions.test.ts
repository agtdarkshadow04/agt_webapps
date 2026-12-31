import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { describe, it } from 'node:test';
import { solveChallenge } from 'altcha-lib';
import type { Challenge } from 'altcha-lib';
import { deriveKey } from 'altcha-lib/algorithms/sha';
import { asOperationOwner } from '@agt/core/server/dataWrite';
import { closedAfterTests } from '@agt/core/testing/server';
import type { EventContent, EventStatus, ManagedEvent } from '../../src/lib/events';
import { insertPendingEvent, setEventStatus } from '../repository/submissions';
import { CSRF, PNG, createMember, createTestServer, memberCookie, multipart, setupAdmin } from './helpers';
import type { TestServer } from './helpers';

const testServer = closedAfterTests((config = '') => createTestServer({ config: `altcha:\n  cost: 1000\n${config}` }));

const EVENT: EventContent = {
  name: 'Rally', type: 'Race', civilization: null, start: '2031-09-10T10:00:00.000Z', end: null, description: 'Come along.', links: ['https://example.org/'],
  galaxy: 'Euclid', region: 'Core', system: 'Athena', planet: null, portalCode: '0123456789AB', coverImageId: null,
};
const COVER = { name: 'cover', fileName: 'cover.png', contentType: 'image/png', data: PNG };

async function solve({ app }: TestServer): Promise<string> {
  const response = await app.inject('/api/submissions/captcha');
  assert.equal(response.statusCode, 200, response.body);
  const challenge = response.json() as Challenge;
  const solution = await solveChallenge({ challenge, deriveKey });
  return Buffer.from(JSON.stringify({ challenge, solution })).toString('base64');
}

interface Submission { event?: object | string; agtUsername?: string; altcha?: string; files?: (typeof COVER)[]; headers?: Record<string, string> }

function submit({ app }: TestServer, { event = {}, agtUsername = 'Ana', altcha = '', files = [], headers = CSRF }: Submission) {
  const { coverImageId: _none, ...content } = EVENT;
  const body = multipart({ event: typeof event === 'string' ? event : JSON.stringify({ ...content, ...event }), agtUsername, altcha }, files);
  return app.inject({ method: 'POST', url: '/api/submissions', payload: body.payload, headers: { ...body.headers, ...headers } });
}

const rows = ({ context }: TestServer, sql: string) => context.db.prepare(sql).raw().all();
const lastAudit = ({ context }: TestServer) => context.logs.listAudit({}, 1).items[0];

describe('a visitor\'s event', () => {
  it('waits for review with its cover, and only the Admin learns who sent it', async () => {
    const server = await testServer();
    const response = await submit(server, { altcha: await solve(server), agtUsername: ' Ana ', files: [COVER] });
    assert.equal(response.statusCode, 201, response.body);
    const { id, status } = response.json();
    assert.equal(status, 'pending');
    assert.deepEqual(rows(server, 'SELECT id, status, submitter_agt_username, submitted_by_member_id FROM events'), [[id, 'pending', 'Ana', null]]);
    assert.deepEqual(rows(server, 'SELECT uploader_type, uploaded_by, unused_since FROM uploads'), [['anonymous', null, null]]);
    const audit = lastAudit(server);
    assert.deepEqual([audit.actorType, audit.actor, audit.targetId, audit.details], ['anonymous', 'Ana', id, { name: 'Rally', cover: true }]);
    assert.equal((await server.app.inject(`/api/events/${id}`)).statusCode, 404);

    await createMember(server, { username: 'mod', displayName: 'Mo', role: 'Moderator' });
    await createMember(server);
    const [moderator, editor] = [await memberCookie(server, 'mod'), await memberCookie(server, 'editor1')];
    const seen = await server.app.inject({ url: `/api/member/events/${id}`, headers: { cookie: moderator } });
    assert.equal(seen.body.includes('Ana'), false);
    const event = seen.json() as ManagedEvent;
    assert.deepEqual([event.submittedBy, event.actions], [null, ['edit', 'publish', 'reject']]);
    const cover = async (cookie = '') => (await server.app.inject({ url: event.coverUrl!, headers: { cookie } })).statusCode;
    assert.deepEqual([await cover(moderator), await cover(editor), await cover()], [200, 404, 404]);
  });

  it('needs a captcha that is solved, is not expired and was not used before', async () => {
    const server = await testServer('  challengeTtlSeconds: 30\n');
    const altcha = await solve(server);
    assert.equal((await submit(server, { altcha })).statusCode, 201);
    const forged = JSON.parse(Buffer.from(altcha, 'base64').toString());
    forged.challenge.parameters.nonce = '00'.repeat(16);
    for (const [name, value] of [['none', ''], ['used', altcha], ['forged', Buffer.from(JSON.stringify(forged)).toString('base64')], ['no captcha', 'abc']]) {
      const refused = await submit(server, { altcha: value, files: [COVER] });
      assert.deepEqual([refused.statusCode, refused.json().error], [400, 'captcha_failed'], name);
    }
    assert.deepEqual(rows(server, 'SELECT count(*) FROM uploads'), [[0]], 'nothing is kept of a refused one');
    assert.deepEqual(rows(server, 'SELECT count(*) FROM altcha_used'), [[1]]);
  });

  it('needs one that is not expired', async (t) => {
    const server = await testServer('  challengeTtlSeconds: 30\n');
    const altcha = await solve(server);
    t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 31_000 });
    assert.equal((await submit(server, { altcha })).json().error, 'captcha_failed');
  });

  it('is refused with what is wrong, before the captcha is used up', async () => {
    const server = await testServer('submissions:\n  rateLimit:\n    max: 100\n');
    const altcha = await solve(server);
    const refused = await submit(server, {
      altcha, agtUsername: ' ', event: { name: '', end: '2031-09-10T09:00:00Z', description: '![x](/uploads/a1b2a1b2-0000-4000-8000-000000000001.png)' },
    });
    assert.deepEqual([refused.statusCode, refused.json().error], [400, 'validation_failed']);
    assert.deepEqual(refused.json().fields.map(({ field, code }: { field: string; code: string }) => `${field} ${code}`),
      ['agtUsername required', 'name required', 'end end_before_start', 'description not_allowed']);
    for (const event of ['', 'null', '[]', '{}', JSON.stringify({ ...EVENT, status: 'published' }), JSON.stringify({ ...EVENT, links: 'https://example.org/' })]) {
      const invalid = await submit(server, { altcha, event });
      assert.deepEqual([invalid.statusCode, invalid.json().error], [400, 'invalid_request'], event);
    }
    const drawing = await submit(server, { altcha, files: [{ ...COVER, data: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>') }] });
    assert.deepEqual([drawing.statusCode, drawing.json().error], [415, 'image_rejected']);
    assert.equal((await submit(server, { altcha, headers: {} })).json().error, 'csrf');
    assert.equal((await submit(server, { altcha })).statusCode, 201);
  });

  it('counts against the limit that the Admin sets, and none is taken while submissions are closed', async () => {
    const server = await testServer();
    const headers = { cookie: await setupAdmin(server), ...CSRF };
    const change = async (values: Record<string, unknown>) => {
      const response = await server.app.inject({ method: 'PUT', url: '/api/admin/settings', headers, payload: { values } });
      assert.equal(response.statusCode, 200, response.body);
    };
    await change({ 'submissions.rateLimit.max': 2 });
    const sent = [];
    for (let time = 0; time < 3; time += 1) sent.push((await submit(server, {})).statusCode);
    assert.deepEqual(sent, [400, 400, 429]);

    await change({ 'submissions.enabled': false, 'submissions.rateLimit.max': 100 });
    assert.equal((await server.app.inject('/api/settings/public')).json().submissionsOpen, false);
    await createMember(server);
    const cookie = await memberCookie(server, 'editor1');
    for (const response of [
      await server.app.inject('/api/submissions/captcha'), await submit(server, {}),
      await server.app.inject({ method: 'POST', url: '/api/member/events', headers: { ...CSRF, cookie }, payload: EVENT }),
    ]) assert.deepEqual([response.statusCode, response.json().error], [403, 'submissions_closed']);
  });
});

async function people(config = '') {
  const server = await testServer(config);
  for (const [username, role] of [['editor1', 'Editor'], ['editor2', 'Editor'], ['mod', 'Moderator']] as const) await createMember(server, { username, displayName: `The ${username}`, role });
  const [editor, other, moderator] = [await memberCookie(server, 'editor1'), await memberCookie(server, 'editor2'), await memberCookie(server, 'mod')];
  const call = async (cookie: string, method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: object) => {
    const response = await server.app.inject({ method, url: `/api/member/events${url}`, headers: { ...CSRF, cookie }, ...(payload ? { payload } : {}) });
    return { status: response.statusCode, body: response.body ? response.json() : null };
  };
  const upload = async (cookie: string) => {
    const { payload, headers } = multipart({}, [{ ...COVER, name: 'file' }]);
    return (await server.app.inject({ method: 'POST', url: '/api/member/uploads', payload, headers: { ...headers, ...CSRF, cookie } })).json() as { id: string; url: string };
  };
  const idOf = (username: string) => (server.context.db.prepare('SELECT id FROM members WHERE username = ?').get(username) as { id: string }).id;
  /** An event of `editor1` with a status. */
  const add = (status: EventStatus) => asOperationOwner(() => {
    const id = insertPendingEvent(server.context.db, { ...EVENT, name: status }, { memberId: idOf('editor1') });
    setEventStatus(server.context.db, id, 1, status);
    return id;
  });
  return { server, editor, other, moderator, call, upload, add };
}

describe('a member\'s event', () => {
  it('needs no captcha, is theirs to change and withdraw while it waits, and its images follow it', async () => {
    const { server, editor, other, call, upload } = await people();
    const [cover, inText] = [await upload(editor), await upload(editor)];
    const created = await call(editor, 'POST', '', { ...EVENT, coverImageId: cover.id, description: `![Map](${inText.url})` });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const { event } = created.body as { event: ManagedEvent };
    assert.deepEqual([event.status, event.submittedBy, event.coverUrl, event.version, event.actions], ['pending', 'The editor1', cover.url, 1, ['edit', 'withdraw']]);
    const unused = () => rows(server, 'SELECT id FROM uploads WHERE unused_since IS NOT NULL').flat();
    assert.deepEqual(unused(), []);
    assert.deepEqual((await call(other, 'GET', `/${event.id}`)).status, 404);
    assert.deepEqual((await call(editor, 'GET', '')).body.items.map(({ id }: ManagedEvent) => id), [event.id]);
    assert.deepEqual((await call(other, 'GET', '')).body.items, []);

    const changed = await call(editor, 'PUT', `/${event.id.toUpperCase()}`, { ...EVENT, name: 'Race', coverImageId: cover.id, version: 1 });
    assert.deepEqual([changed.status, changed.body.event.name, changed.body.event.version], [200, 'Race', 2]);
    assert.deepEqual(lastAudit(server).details, { name: 'Race', changed: ['name', 'description'] });
    assert.deepEqual(unused(), [inText.id]);
    assert.equal((await call(editor, 'PUT', `/${event.id}`, { ...EVENT, version: 1 })).body.error, 'conflict');
    assert.equal((await call(editor, 'DELETE', `/${event.id}?version=1`)).body.error, 'conflict');
    assert.equal((await call(other, 'DELETE', `/${event.id}?version=2`)).status, 404);
    assert.equal((await call(editor, 'DELETE', `/${event.id}?version=2`)).status, 204);
    assert.deepEqual(rows(server, 'SELECT count(*) FROM events'), [[0]]);
    assert.deepEqual(unused().sort(), [cover.id, inText.id].sort());
  });

  it('shows no images that others uploaded, but keeps those it has', async () => {
    const { editor, moderator, call, upload } = await people();
    const [own, foreign] = [await upload(editor), await upload(moderator)];
    const fields = (body: { fields?: { field: string; code: string }[] }) => body.fields?.map(({ field, code }) => `${field} ${code}`);
    assert.deepEqual(fields((await call(editor, 'POST', '', { ...EVENT, coverImageId: foreign.id })).body), ['coverImageId not_allowed']);
    assert.deepEqual(fields((await call(editor, 'POST', '', { ...EVENT, description: `[Map](${foreign.url})` })).body), ['description not_allowed']);
    assert.deepEqual(fields((await call(editor, 'POST', '', { ...EVENT, coverImageId: 'a1b2a1b2-0000-4000-8000-000000000001' })).body), ['coverImageId not_allowed']);
    const { event } = (await call(editor, 'POST', '', { ...EVENT, coverImageId: own.id })).body;
    const kept = await call(moderator, 'PUT', `/${event.id}`, { ...EVENT, coverImageId: own.id, description: `![Map](${foreign.url})`, version: 1 });
    assert.deepEqual([kept.status, kept.body.event.coverUrl, kept.body.event.submittedBy], [200, own.url, 'The editor1']);
    const both = await call(editor, 'PUT', `/${event.id}`, { ...EVENT, coverImageId: own.id, description: `![Map](${foreign.url}) again`, version: 2 });
    assert.equal(both.status, 200, 'the Moderator\'s image is there already');
  });

  it('counts against the limit of its member, not of an address', async () => {
    const { editor, other, call } = await people('submissions:\n  rateLimit:\n    max: 1\n');
    assert.deepEqual([(await call(editor, 'POST', '', EVENT)).status, (await call(editor, 'POST', '', EVENT)).status, (await call(other, 'POST', '', EVENT)).status], [201, 429, 201]);
  });

  it('is refused without a session, without the CSRF header and with a field that does not belong to it', async () => {
    const { server, editor, call } = await people();
    assert.equal((await call('', 'POST', '', EVENT)).status, 401);
    const noHeader = await server.app.inject({ method: 'POST', url: '/api/member/events', headers: { cookie: editor }, payload: EVENT });
    assert.equal(noHeader.json().error, 'csrf');
    assert.equal((await call(editor, 'POST', '', { ...EVENT, status: 'published' })).status, 400);
    assert.equal((await call(editor, 'POST', '', { ...EVENT, name: '' })).body.error, 'validation_failed');
  });
});

describe('the review', () => {
  it('lets Moderators publish, reject and unpublish, and nobody else', async () => {
    const { server, editor, moderator, call, add } = await people();
    const paths = { publish: ['pending', 'published'], reject: ['pending', 'rejected'], unpublish: ['published', 'unpublished'] } as const;
    for (const [step, [from, to]] of Object.entries(paths)) {
      for (const status of ['pending', 'published', 'unpublished', 'rejected'] as const) {
        const id = add(status);
        assert.equal((await call(editor, 'POST', `/${id}/${step}`, { version: 2 })).status, 403, `${step} of ${status} by its Editor`);
        assert.equal((await call(moderator, 'POST', `/${id}/${step}`, { version: 1 })).status, 409, 'an old version');
        const done = await call(moderator, 'POST', `/${id}/${step}`, { version: 2 });
        assert.deepEqual([done.status, done.body.event?.status], status === from ? [200, to] : [403, undefined], `${step} of ${status}`);
        if (status === from) {
          assert.deepEqual([lastAudit(server).actor, lastAudit(server).details], ['mod', { name: status, from, to }]);
          assert.equal((await server.app.inject(`/api/events/${id}`)).statusCode, to === 'published' ? 200 : 404);
        }
      }
    }
  });

  it('has a list and a count of what waits, which Editors do not get', async () => {
    const { editor, moderator, call, add } = await people();
    const waiting = [add('pending'), add('pending'), add('pending')];
    add('published');
    assert.deepEqual((await call(moderator, 'GET', '/counts')).body, { pending: 3 });
    const first = (await call(moderator, 'GET', '/pending?limit=2')).body;
    const second = (await call(moderator, 'GET', `/pending?limit=2&cursor=${first.nextCursor}`)).body;
    assert.deepEqual([first.items.length, second.items.length, second.nextCursor], [2, 1, null]);
    assert.deepEqual([...first.items, ...second.items].map(({ id }: ManagedEvent) => id).sort(), waiting.sort());
    for (const url of ['/counts', '/pending']) assert.equal((await call(editor, 'GET', url)).status, 403);
  });

  it('keeps who submitted a published event from other Editors', async () => {
    const { editor, other, moderator, call, add } = await people();
    const id = add('published');
    const names = [];
    for (const cookie of [editor, other, moderator]) names.push((await call(cookie, 'GET', `/${id}`)).body.submittedBy);
    assert.deepEqual(names, ['The editor1', null, 'The editor1']);
    for (const status of ['pending', 'rejected', 'unpublished'] as const) assert.equal((await call(other, 'GET', `/${add(status)}`)).status, 404);
  });
});

it('a backup brings the captcha\'s key and the images of submitted events back', async () => {
  const server = await testServer();
  const headers = { cookie: await setupAdmin(server), ...CSRF };
  await submit(server, { altcha: await solve(server), files: [COVER] });
  const key = () => rows(server, "SELECT value FROM app_secrets WHERE name = 'altcha_hmac_key'");
  const [before] = key();
  const backup = await server.app.inject({ url: '/api/admin/backup', headers });
  asOperationOwner(() => server.context.db.exec("DELETE FROM events; UPDATE app_secrets SET value = 'other' WHERE name = 'altcha_hmac_key'"));
  const body = multipart({ action: 'restore' }, [{ name: 'backup', fileName: 'backup.zip', contentType: 'application/zip', data: backup.rawPayload }]);
  const restored = await server.app.inject({ method: 'POST', url: '/api/admin/restore', payload: body.payload, headers: { ...headers, ...body.headers } });
  assert.equal(restored.statusCode, 200, restored.body);
  assert.deepEqual(key(), [before]);
  assert.match(String(before), /^[0-9a-f]{64}$/);
  const [[cover]] = rows(server, 'SELECT u.id FROM events e JOIN uploads u ON u.id = e.cover_image_id') as string[][];
  assert.equal(readdirSync(server.context.config.uploadsDir).includes(`${cover}.png`), true);
  assert.equal((await submit(server, { altcha: await solve(server) })).statusCode, 201);
});
