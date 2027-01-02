import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { Type } from '@sinclair/typebox';
import type { FastifyInstance } from 'fastify';
import {
  displayNameError, isSecurityLevel, memberUsernameError, newPasswordError, normalizeMemberUsername, roleOrder,
} from '../lib/members';
import { nameKey } from '../lib/validation';
import { buildApp } from '../server/app';
import type { AppDefinition } from '../server/app';
import { HttpError } from '../server/http';
import { answerSignIn } from '../server/memberSession';
import { MemberAuthService } from '../server/members';
import type { MembersDefinition } from '../server/members';
import { memberCount } from '../server/repository/members';
import { route } from '../server/route';
import { defineSettings } from '../server/settings';
import { LOG_SETTINGS, siteSettings } from '../server/config';
import { EXAMPLE } from './fixtures/exampleApp';
import type { ExampleContext } from './fixtures/exampleApp';
import { NOTES, closeNotes, openNotes } from './fixtures/notesApp';

const PASSWORD = 'member password 1234';
const CSRF = { 'x-agt-request': '1' };

describe('the rules of a member (MEM-1 to MEM-3)', () => {
  it('orders roles', () => {
    const atLeast = roleOrder(['Writer', 'Reviewer']);
    assert.equal(atLeast('Reviewer', 'Writer'), true);
    assert.equal(atLeast('Writer', 'Writer'), true);
    assert.equal(atLeast('Writer', 'Reviewer'), false);
  });

  it('knows the security levels 0–5 (MEM-2)', () => {
    assert.equal(isSecurityLevel(0), true);
    assert.equal(isSecurityLevel(5), true);
    assert.equal(isSecurityLevel(6), false);
    assert.equal(isSecurityLevel('1'), false);
  });

  it('checks local usernames after trimming and lowercasing', () => {
    assert.equal(normalizeMemberUsername('  Igor.Gravemind '), 'igor.gravemind');
    assert.equal(memberUsernameError(' Valid_Name-1.x '), null);
    assert.equal(memberUsernameError('ab')?.code, 'too_short');
    assert.equal(memberUsernameError('a'.repeat(65))?.code, 'too_long');
    assert.equal(memberUsernameError('has space')?.code, 'invalid_format');
    assert.equal(memberUsernameError('')?.code, 'required');
  });

  it('checks passwords and display names', () => {
    assert.equal(newPasswordError('x'.repeat(11))?.code, 'too_short');
    assert.equal(newPasswordError('x'.repeat(12)), null);
    assert.equal(newPasswordError('x'.repeat(1025))?.code, 'too_long');
    assert.equal(displayNameError(' AGTDarkShadow04 '), null);
    assert.equal(displayNameError('x'.repeat(42)), null);
    assert.equal(displayNameError('x'.repeat(43))?.code, 'too_long');
    assert.equal(displayNameError('a\u0007b')?.code, 'invalid_format');
    assert.equal(displayNameError('  ')?.code, 'required');
  });

  it('compares names ignoring case, in NFC', () => {
    assert.equal(nameKey(' Ana '), nameKey('ANA'));
    assert.equal(nameKey('Cafe\u0301'), nameKey('CAFÉ'));
    assert.notEqual(nameKey('Ana'), nameKey('Anna'));
  });
});

/** Another way to sign in: the test says who comes and whether it is on. */
const badge = { on: true, ids: new Map<string, string>() };
const MEMBERS: MembersDefinition<ExampleContext> = {
  roles: ['Writer', 'Reviewer'],
  securityLevels: false,
  signInMethods: [{
    source: 'badge',
    available: () => badge.on,
    managedElsewhere: () => new HttpError(409, 'managed_by_badge', 'The badge office manages this member.'),
    adminFields: { schema: { badge: Type.String() }, read: (_db, id) => ({ badge: badge.ids.get(id) }) },
    // Any switch will do.
    enabledBy: 'uploads.membersManage',
    routes: (app, context) => [
      route({
        method: 'POST', url: '/api/member/badge', auth: 'none', csrf: true, writesData: true,
        operationId: 'badgeSignIn', tag: 'auth', summary: 'Signs in with a badge.',
        schema: { body: Type.Object({ badge: Type.String(), role: Type.String() }), response: { 200: Type.Object({ id: Type.String() }) } },
        handler: async (request, reply) => {
          const { badge: number, role } = request.body;
          const id = [...badge.ids].find(([, value]) => value === number)?.[0] ?? null;
          const signedIn = new MemberAuthService(app, context).completeSignIn(
            { source: 'badge', memberId: id, displayName: `Badge ${number}`, role, securityLevel: 4, maxSeconds: 60 },
            (memberId) => {
              if (number === 'unreadable') throw new Error('The badge cannot be saved');
              badge.ids.set(memberId, number);
            },
          );
          return answerSignIn(context, request, reply, signedIn);
        },
      }),
    ],
  }],
};

const PEOPLE: AppDefinition<ExampleContext> = {
  ...EXAMPLE,
  members: MEMBERS,
  onSettingsChange: undefined,
  routes: () => [
    route({
      method: 'GET', url: '/api/greeting', auth: 'viewer', writesData: false,
      operationId: 'greet', tag: 'example', summary: 'Greets the reader.',
      schema: { response: { 200: Type.Object({ name: Type.String() }) } },
      handler: async (request) => ({ name: request.viewer?.displayName ?? 'visitor' }),
    }),
  ],
};

const dir = mkdtempSync(path.join(tmpdir(), 'agt-core-members-'));
const open: { app: FastifyInstance; context: ExampleContext }[] = [];
after(async () => {
  for (const { app, context } of open) { await app.close(); closeNotes(context); }
  rmSync(dir, { recursive: true, force: true });
});

/** The app with its Admin signed in. */
async function people(definition = PEOPLE) {
  const context: ExampleContext = { ...openNotes(path.join(dir, String(open.length))), setupPassword: 'temporary-setup-password', apiKey: null };
  const app = await buildApp(definition, context);
  open.push({ app, context });
  const send = (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, cookie = '', payload?: object) =>
    app.inject({ method, url, headers: { ...CSRF, cookie }, ...(payload ? { payload } : {}) });
  const cookieOf = (response: Awaited<ReturnType<typeof send>>) => String(response.headers['set-cookie']).split(';')[0];
  const admin = cookieOf(await send('POST', '/api/setup', '', {
    setupPassword: 'temporary-setup-password', username: 'admin', password: 'correct horse battery staple',
  }));
  const create = async (username: string, role = 'Writer') =>
    (await send('POST', '/api/admin/members', admin, { username, displayName: `The ${username}`, role, password: PASSWORD })).json().member;
  const signIn = async (username: string, password = PASSWORD, rememberMe = false) => {
    const response = await send('POST', '/api/member/login', '', { username, password, rememberMe });
    return { status: response.statusCode, cookie: cookieOf(response), header: String(response.headers['set-cookie']), body: response.json() };
  };
  const status = async (cookie: string) => (await send('GET', '/api/member/session', cookie)).statusCode;
  const useBadge = (number: string, role: string) => send('POST', '/api/member/badge', '', { badge: number, role });
  return { app, context, send, cookieOf, admin, create, signIn, status, useBadge };
}

describe('member accounts of an app without security levels', () => {
  it('are created by the Admin and never show a level', async () => {
    const { send, admin, create, signIn } = await people();
    const ana = await create('Ana');
    assert.deepEqual(Object.keys(ana).sort(), ['authSource', 'badge', 'createdAt', 'displayName', 'id', 'isActive', 'role', 'updatedAt', 'username']);
    assert.equal(ana.badge, null);
    const refused = await send('POST', '/api/admin/members', admin, { username: 'bo', displayName: 'the ANA', role: 'Writer', password: 'short' });
    assert.deepEqual(refused.json().fields.map(({ field, code }: { field: string; code: string }) => [field, code]),
      [['username', 'too_short'], ['password', 'too_short'], ['displayName', 'duplicate']]);
    for (const body of [{ role: 'Admin' }, { role: 'Writer', securityLevel: 2 }]) {
      const response = await send('POST', '/api/admin/members', admin, { username: 'bob', displayName: 'Bob', password: PASSWORD, ...body });
      assert.equal(response.statusCode, 400, JSON.stringify(body));
    }
    const { body, header } = await signIn(' ANA ');
    assert.deepEqual(body, { id: ana.id, username: 'ana', displayName: 'The Ana', role: 'Writer', authSource: 'local' });
    assert.match(header, /^agt_example_member_session=[\w-]{43}; .*HttpOnly; SameSite=Strict/);
    const audit = (await send('GET', '/api/admin/logs/audit?search=createMember', admin)).body;
    assert.equal(audit.includes('securityLevel'), false);
  });

  it('answer every failed sign-in alike, and never let one cookie stand in for the other', async () => {
    const { send, admin, create, signIn, status, useBadge } = await people();
    const ana = await create('ana');
    await useBadge('7', 'Writer');
    await send('PUT', `/api/admin/members/${(await create('gone')).id}`, admin, { displayName: 'Gone', role: 'Writer', isActive: false });
    for (const [name, password] of [['ana', 'wrong'], ['nobody', PASSWORD], ['gone', PASSWORD], ['Badge 7', PASSWORD]]) {
      const { status: code, body } = await signIn(name, password);
      assert.equal(code, 401, name);
      assert.deepEqual(body, { error: 'invalid_credentials', message: 'The username or password is incorrect.' });
    }
    const { cookie } = await signIn('ana');
    assert.equal(await status(admin), 401);
    assert.equal((await send('GET', `/api/admin/members?q=${ana.username}`, cookie)).statusCode, 401);
    assert.deepEqual((await send('GET', '/api/greeting', cookie)).json(), { name: 'The ana' });
    assert.deepEqual((await send('GET', '/api/greeting', 'agt_example_member_session=wrong')).json(), { name: 'visitor' });
  });

  it('end their sessions with whatever ends their access (AUTH-4)', async () => {
    const { send, admin, create, signIn, status } = await people();
    const { id } = await create('ana');
    const url = `/api/admin/members/${id}`;
    const same = { displayName: 'The ana', role: 'Writer', isActive: true };
    for (const [name, act, expected] of [
      ['a new name', () => send('PUT', url, admin, { ...same, displayName: 'Ana B.' }), 200],
      ['the same username', () => send('PUT', url, admin, { ...same, username: ' ANA ' }), 200],
      ['another role', () => send('PUT', url, admin, { ...same, role: 'Reviewer' }), 401],
      ['a new password', () => send('POST', `${url}/password`, admin, { password: PASSWORD }), 401],
      ['the Admin', () => send('POST', `${url}/logout`, admin), 401],
      ['a deactivation', () => send('PUT', url, admin, { ...same, role: 'Reviewer', isActive: false }), 401],
      ['a deletion', () => send('DELETE', url, admin), 401],
    ] as const) {
      const { cookie } = await signIn('ana');
      const response = await act();
      assert.ok(response.statusCode < 300, `${name}: ${response.body}`);
      assert.equal(await status(cookie), expected, name);
    }
  });

  it('get a new username from the Admin, with everything else as it was (AUTH-4, LOG-14)', async () => {
    const { send, admin, create, signIn, status } = await people();
    const ana = await create('ana');
    await create('bob');
    const { cookie } = await signIn('ana');
    const put = (username: string, more = {}) =>
      send('PUT', `/api/admin/members/${ana.id}`, admin, { username, displayName: 'The ana', role: 'Writer', isActive: true, ...more });
    for (const [username, code] of [['Bob', 'duplicate'], ['an', 'too_short'], ['ana b', 'invalid_format'], [' ', 'required']]) {
      const refused = await put(username);
      assert.deepEqual([refused.statusCode, refused.json().fields.map((field: { field: string; code: string }) => [field.field, field.code])],
        [400, [['username', code]]], username);
    }
    assert.deepEqual((await put('bob', { displayName: 'The BOB' })).json().fields.map((field: { field: string }) => field.field), ['username', 'displayName']);
    assert.equal(await status(cookie), 200, 'a refused change ends nothing');

    const { member } = (await put(' Ana.B ')).json();
    assert.deepEqual({ ...member, updatedAt: '' }, { ...ana, username: 'ana.b', updatedAt: '' });
    assert.equal(await status(cookie), 401);
    assert.deepEqual([(await signIn('ana')).status, (await signIn('ana.b')).body.id], [401, ana.id]);
    const { items } = (await send('GET', '/api/admin/logs/audit?action=replaceMember&outcome=success', admin)).json();
    assert.deepEqual(items.map((item: { details: object }) => item.details), [{ username: 'ana.b', changed: ['username'], previousUsername: 'ana' }]);
    const successor = await send('POST', '/api/admin/members', admin, { username: 'ana', displayName: 'Another Ana', role: 'Writer', password: PASSWORD });
    assert.equal(successor.statusCode, 201, 'the old name is free again');
  });

  it('change their own password, which ends their other sessions', async () => {
    const { send, create, signIn, status } = await people();
    await create('ana');
    const [here, elsewhere] = [await signIn('ana'), await signIn('ana')];
    const change = (currentPassword: string, password: string) => send('POST', '/api/member/password', here.cookie, { currentPassword, password });
    assert.equal((await change('wrong', 'another password 1')).statusCode, 401);
    assert.equal((await change(PASSWORD, 'short')).json().fields[0].code, 'too_short');
    assert.equal((await change(PASSWORD, 'another password 1')).statusCode, 200);
    assert.deepEqual([await status(here.cookie), await status(elsewhere.cookie)], [200, 401]);
    assert.equal((await signIn('ana')).status, 401);
    const again = await signIn('ana', 'another password 1');
    assert.equal((await send('POST', '/api/member/logout', again.cookie, { allDevices: true })).statusCode, 204);
    assert.deepEqual([await status(here.cookie), await status(again.cookie)], [401, 401]);
  });

  it('stay signed in only while Remember me is on', async () => {
    const { send, admin, create, signIn, context } = await people();
    await create('ana');
    const age = (header: string) => Number(/Max-Age=(\d+)/.exec(header)![1]);
    assert.ok(age((await signIn('ana', PASSWORD, true)).header) <= 12 * 3600, 'it is off by default');
    assert.equal((await send('PUT', '/api/admin/settings', admin, { values: { 'session.rememberMe': true } })).statusCode, 200);
    const remembered = await signIn('ana', PASSWORD, true);
    assert.ok(age(remembered.header) > 29 * 86_400);
    // Two days later the session renews and its cookie goes again.
    context.db.prepare('UPDATE member_sessions SET expires_at = ? WHERE remembered = 1').run(new Date(Date.now() + 28 * 86_400_000).toISOString());
    const renewed = await send('GET', '/api/member/session', remembered.cookie);
    assert.ok(age(String(renewed.headers['set-cookie'])) > 29 * 86_400);
    await send('PUT', '/api/admin/settings', admin, { values: { 'session.rememberMe': false } });
    const { expires_at, remembered: flag } = context.db.prepare('SELECT * FROM member_sessions ORDER BY expires_at DESC').get() as { expires_at: string; remembered: number };
    assert.equal(flag, 0);
    assert.ok(Date.parse(expires_at) <= Date.now() + 12 * 3_600_000);
  });
});

describe('another way to sign in', () => {
  it('creates the member once and refreshes them, ending other sessions when the role changed', async () => {
    const { send, admin, status, cookieOf, useBadge, context } = await people();
    const first = cookieOf(await useBadge('42', 'Writer'));
    const second = await useBadge('42', 'Writer');
    assert.ok(Number(/Max-Age=(\d+)/.exec(String(second.headers['set-cookie']))![1]) <= 60, 'no longer than the other service allows');
    assert.deepEqual([memberCount(context.db), await status(first)], [1, 200]);
    await useBadge('42', 'Reviewer');
    assert.deepEqual([memberCount(context.db), await status(first)], [1, 401]);
    const [member] = (await send('GET', '/api/admin/members', admin)).json().items;
    assert.deepEqual([member.username, member.role, member.authSource, member.badge], ['Badge 42', 'Reviewer', 'badge', '42']);
    assert.equal((context.db.prepare('SELECT security_level FROM members').get() as { security_level: number }).security_level, 0, 'the app has no levels');
  });

  it('leaves no member behind when its own data cannot be saved', async () => {
    const { useBadge, context } = await people();
    assert.equal((await useBadge('unreadable', 'Writer')).statusCode, 500);
    assert.equal(memberCount(context.db), 0);
  });

  it('manages its members, except whether they are active', async () => {
    const { send, admin, cookieOf, status, useBadge } = await people();
    const response = await useBadge('9', 'Writer');
    const url = `/api/admin/members/${response.json().id}`;
    const same = { displayName: 'Badge 9', role: 'Writer', isActive: true };
    for (const [method, path, body] of [
      ['PUT', url, { ...same, role: 'Reviewer' }], ['PUT', url, { ...same, displayName: 'Nine' }], ['PUT', url, { ...same, username: 'nine' }], ['POST', `${url}/password`, { password: PASSWORD }],
    ] as const) assert.equal((await send(method, path, admin, body)).json().error, 'managed_by_badge');
    const own = await send('POST', '/api/member/password', cookieOf(response), { currentPassword: PASSWORD, password: PASSWORD });
    assert.equal(own.json().error, 'managed_by_badge');
    assert.equal((await send('PUT', url, admin, { ...same, isActive: false })).statusCode, 200);
    assert.equal(await status(cookieOf(response)), 401);
    assert.equal((await useBadge('9', 'Writer')).json().error, 'invalid_credentials');
  });

  it('end their sessions when the setting that switches it on is turned off', async () => {
    const { send, admin, create, signIn, status, useBadge, cookieOf } = await people();
    await create('Ana');
    const local = (await signIn('ana')).cookie;
    const cookie = cookieOf(await useBadge('off', 'Writer'));
    const set = (key: string, value: unknown) => send('PUT', '/api/admin/settings', admin, { values: { [key]: value } });
    await set('site.title', 'Another title');
    assert.equal(await status(cookie), 200, 'another setting changes nothing');
    assert.equal((await set('uploads.membersManage', false)).statusCode, 200);
    assert.equal(await status(cookie), 401);
    assert.equal(await status(local), 200, 'a local account stays signed in');
  });

  it('counts for nothing while it is not available', async () => {
    const { cookieOf, status, useBadge } = await people();
    const cookie = cookieOf(await useBadge('5', 'Writer'));
    badge.on = false;
    try {
      assert.equal(await status(cookie), 401);
    } finally {
      badge.on = true;
    }
    assert.equal(await status(cookie), 200);
  });
});

describe('an app', () => {
  it('needs the Remember me settings to have members', async () => {
    const without = defineSettings({ ...siteSettings('Example'), ...LOG_SETTINGS });
    const context: ExampleContext = { ...openNotes(path.join(dir, 'without')), apiKey: null };
    try {
      await assert.rejects(buildApp({ ...PEOPLE, settings: without }, context), /needs SESSION_SETTINGS/);
    } finally {
      closeNotes(context);
    }
  });

  it('without members has no member routes, and its tables stay empty', async () => {
    const { send, context, admin } = await people({ ...EXAMPLE, ...NOTES, images: undefined });
    assert.equal((await send('POST', '/api/member/login', '', { username: 'ana', password: PASSWORD })).statusCode, 404);
    assert.equal((await send('GET', '/api/admin/members', admin)).statusCode, 404);
    assert.equal(memberCount(context.db), 0);
  });
});

describe("a rate limit of an app's own", () => {
  it('counts per member instead of per address, and follows a changed setting at once (SEC-7)', async () => {
    let max = 2;
    const { send, create, signIn } = await people({
      ...PEOPLE,
      routes: () => [route({
        method: 'POST', url: '/api/member/thing', auth: 'member', writesData: false, rateLimit: { limit: () => ({ max, windowMinutes: 1 }), perMember: true },
        operationId: 'makeThing', tag: 'example', summary: 'Makes a thing.', schema: { response: { 200: Type.Object({}) } }, handler: async () => ({}),
      })],
    });
    await create('ana');
    await create('ben');
    const [ana, ben] = [(await signIn('ana')).cookie, (await signIn('ben')).cookie];
    const statuses = async (cookie: string, times: number) => {
      const found = [];
      for (let time = 0; time < times; time += 1) found.push((await send('POST', '/api/member/thing', cookie)).statusCode);
      return found;
    };
    assert.deepEqual(await statuses(ana, 3), [200, 200, 429]);
    assert.deepEqual(await statuses(ben, 1), [200], 'at the same address');
    max = 10;
    assert.deepEqual(await statuses(ana, 1), [200]);
  });
});
