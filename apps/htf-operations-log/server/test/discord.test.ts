/** What the app posts to Discord, and when. The library's own tests cover the sending; this Discord is a stand-in on this machine. */
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, beforeEach, describe, it } from 'node:test';
import { ADMIN, closedAfterTests, cookieFrom } from '@agt/core/testing/server';
import { logStartup } from '@agt/core/server/startup';
import { discordPayload } from '@agt/discord/server/message';
import { sendDueMessages } from '@agt/discord/server/sender';
import type { ManagedLogDetails } from '../../src/lib/logs';
import { APP } from '../app';
import { DISCORD_MESSAGES, announcement } from '../discord';
import { getPublishedLog } from '../repository';
import { CSRF, createMember, createTestServer, memberCookie, multipart, seedLog, setupAdmin } from './helpers';
import type { TestServer } from './helpers';

let posted: { embeds: { title: string; description: string }[] }[] = [];
const discord = http.createServer((request, response) => {
  const chunks: Buffer[] = [];
  request.on('data', (chunk: Buffer) => chunks.push(chunk));
  request.on('end', () => {
    posted.push(JSON.parse(Buffer.concat(chunks).toString('utf8')) as (typeof posted)[number]);
    response.writeHead(204).end();
  });
});
let webhook = '';
before(async () => {
  await new Promise<void>((resolve) => discord.listen(0, '127.0.0.1', resolve));
  webhook = `http://127.0.0.1:${(discord.address() as AddressInfo).port}/api/webhooks/123456789012345678/token_ABC`;
});
after(async () => {
  discord.closeAllConnections();
  await new Promise((resolve) => discord.close(resolve));
});
beforeEach(() => { posted = []; });

const start = closedAfterTests(createTestServer);
const SITE = 'site:\n  publicUrl: https://logs.example.org\n';
const ON = `${SITE}discord:\n  announce:\n    enabled: true\n`;

async function world({ config = ON, url = true } = {}) {
  const test = await start({ config, own: { discordWebhooks: { announce: url ? webhook : null } } });
  const admin = await setupAdmin(test);
  await createMember(test, { username: 'arch', displayName: 'IGravemind', role: 'Archivist' });
  const member = await memberCookie(test, 'arch');
  const call = (method: 'GET' | 'POST' | 'DELETE', path: string, payload?: object, base = '/api/member/logs', cookie = member) =>
    test.app.inject({ method, url: `${base}${path}`, headers: { ...CSRF, cookie }, ...(payload ? { payload } : {}) });
  const get = async (id: string) => (await call('GET', `/${id}`)).json() as ManagedLogDetails;
  const step = async (id: string, name: string, more: object = {}) => {
    const answer = await call('POST', `/${id}/${name}`, { version: (await get(id)).version, ...more });
    assert.equal(answer.statusCode, 200, answer.body);
    return answer.json() as { log: ManagedLogDetails; announced: boolean };
  };
  const submitted = () => seedLog(test, { status: 'submitted', publishedAt: null });
  return { test, admin, call, get, step, submitted };
}

const outbox = ({ context }: TestServer) =>
  (context.db.prepare('SELECT * FROM discord_outbox ORDER BY created_at, rowid').all() as { webhook: string; event: string; subject_id: string; status: string; last_error: string }[])
    .map(({ webhook: name, event, subject_id: id, status, last_error: error }) => [name, event, id, status, error]);
const send = ({ context }: TestServer) => sendDueMessages(context, DISCORD_MESSAGES, { warn: () => {} });

describe('announcing a log', () => {
  it('posts it once, when it is first published', async () => {
    const { test, get, step, submitted } = await world();
    const id = submitted();
    assert.equal((await get(id)).canAnnounce, true);
    const { log, announced } = await step(id, 'publish');
    assert.deepEqual([announced, log.canAnnounce], [true, false]);
    assert.equal(await send(test), 1);
    assert.equal(posted[0].embeds[0].title, 'HTF Alba Research Academy');
    await step(id, 'unpublish');
    assert.equal((await get(id)).canAnnounce, false);
    assert.equal((await step(id, 'publish', { notify: true })).announced, false);
    assert.deepEqual(outbox(test), [['announce', 'published', id, 'sent', '']]);
  });

  it('leaves out a log that its publisher keeps quiet, and one that was public before', async () => {
    const { test, step, submitted } = await world();
    const quiet = submitted();
    assert.equal((await step(quiet, 'publish', { notify: false })).announced, false);
    await step(quiet, 'unpublish');
    assert.equal((await step(quiet, 'publish')).announced, false);
    const old = seedLog(test);
    await step(old, 'unpublish');
    assert.equal((await step(old, 'publish')).announced, false);
    assert.deepEqual(outbox(test), []);
  });

  it('does nothing while it is off, has no webhook, or no address for its links', async () => {
    for (const options of [{ config: SITE }, { url: false }, { config: 'discord:\n  announce:\n    enabled: true\n' }]) {
      const { test, get, step, submitted } = await world(options);
      const id = submitted();
      assert.equal((await get(id)).canAnnounce, false);
      assert.equal((await step(id, 'publish')).announced, false);
      assert.deepEqual(outbox(test), []);
    }
  });

  it('forgets one that is unpublished or deleted before it was sent', async () => {
    const { test, call, step, submitted } = await world();
    const unpublished = submitted();
    await step(unpublished, 'publish');
    await step(unpublished, 'unpublish');
    const deleted = submitted();
    const { log } = await step(deleted, 'publish');
    assert.equal((await call('DELETE', `/${deleted}?version=${log.version}`)).statusCode, 204);
    assert.deepEqual(outbox(test).map(([, , id]) => id), [unpublished]);
    assert.equal(await send(test), 0);
    assert.deepEqual([outbox(test), posted], [[], []]);
  });

  it('is given up by a restore, which must not post old news', async () => {
    const { test, admin, call, step, submitted } = await world();
    const id = submitted();
    await step(id, 'publish');
    const backup = await call('GET', '/backup', undefined, '/api/admin', admin);
    const form = multipart({ action: 'restore' }, [{ name: 'backup', fileName: 'backup.zip', contentType: 'application/zip', data: backup.rawPayload }]);
    const restored = await test.app.inject({ method: 'POST', url: '/api/admin/restore', payload: form.payload, headers: { ...form.headers, ...CSRF, cookie: admin } });
    assert.equal(restored.statusCode, 200, restored.body);
    assert.equal(await send(test), 0);
    // The restore signed the Admin out.
    const again = cookieFrom(await test.app.inject({ method: 'POST', url: '/api/admin/login', headers: CSRF, payload: ADMIN }));
    const { failed } = (await call('GET', '/discord', undefined, '/api/admin', again)).json() as { failed: Record<string, unknown>[] };
    assert.deepEqual(failed.map(({ subjectTitle, error }) => [subjectTitle, error]), [['HTF Alba Research Academy', 'restored']]);
  });

  it('is audited without the address of the webhook', async () => {
    const { test, step, submitted } = await world();
    await step(submitted(), 'publish');
    const { items } = test.context.logs.listAudit({}, 100);
    assert.deepEqual(items.find(({ action }) => action === 'publishLog')!.details, { status: 'published', announced: true });
    assert.equal(JSON.stringify(items).includes('token_ABC'), false);
  });
});

describe('the message', () => {
  const site = { publicUrl: 'https://logs.example.org', title: 'HTF Operations Log' };

  it('has the start of the text, what the log’s page shows first, and a link', async () => {
    const test = await start();
    const id = seedLog(test, { body: `${'A long report. '.repeat(40)}\n\nThe second paragraph.` });
    const [embed] = (discordPayload(announcement(getPublishedLog(test.context.db, id)!), site) as
      { embeds: { title: string; url: string; description: string; fields: { name: string; value: string }[]; footer: { text: string } }[] }).embeds;
    const url = `https://logs.example.org/?log=${id}`;
    assert.deepEqual([embed.title, embed.url, embed.footer.text], ['HTF Alba Research Academy', url, 'HTF Operations Log']);
    assert.match(embed.description, /^A long report\. .{350,400}…\n\n\[Read full log\]\(/s);
    assert.ok(embed.description.endsWith(`(${url})`));
    assert.equal(embed.description.includes('second paragraph'), false);
    // Discord shows an escaped character as it is.
    assert.deepEqual(embed.fields.map(({ name, value }) => [name, value.replaceAll('\\', '')]), [
      ['Date', '2026-06-20 – 2026-06-24 (stardate 3742.20.06)'],
      ['Place', 'Hyades · Oimudumu · AGT Momusthandi HTF · Isma O29'],
      ['Significance', 'Low'], ['Event type', 'Base'], ['Reporting traveller', 'IGravemind'],
    ]);
  });
});

describe('starting', () => {
  it('names what is missing while announcements are on', async () => {
    const { test } = await world({ config: 'discord:\n  announce:\n    enabled: true\n', url: false });
    const warnings: string[] = [];
    logStartup({ info: () => {}, warn: (_data: unknown, message: string) => warnings.push(message) } as never, APP, test.context,
      { migrations: [], logMigrations: [], address: 'http://127.0.0.1:8083' });
    assert.ok(warnings.includes('Discord (announce) is on but not available: set AGT_HTF_OPERATIONS_LOG_DISCORD_ANNOUNCE_WEBHOOK_URL, site.publicUrl.'), warnings.join('\n'));
  });

  it('stops at an address that is no webhook, without repeating it', () => {
    const read = (value: string) => APP.ownContext!({ AGT_HTF_OPERATIONS_LOG_DISCORD_ANNOUNCE_WEBHOOK_URL: value });
    assert.throws(() => read('https://example.org/secret'), (error: Error) =>
      error.message.includes('AGT_HTF_OPERATIONS_LOG_DISCORD_ANNOUNCE_WEBHOOK_URL') && !error.message.includes('secret'));
    assert.equal(read('').discordWebhooks.announce, null);
  });
});
