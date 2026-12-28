import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, beforeEach, describe, it } from 'node:test';
import { ConfigError } from '@agt/core/server/config';
import { asOperationOwner, maintenanceError } from '@agt/core/server/dataWrite';
import { logStartup } from '@agt/core/server/startup';
import { DiscordClient } from '../server/client';
import { checkDiscordWebhookUrl } from '../server/config';
import { discordPayload } from '../server/message';
import type { DiscordMessage } from '../server/message';
import { deleteDiscordMessages, giveUpRestoredMessages, queueDiscordMessage } from '../server/outbox';
import { DISCORD_MAX_ATTEMPTS, backoffSeconds, sendDueMessages } from '../server/sender';
import { CSRF, EXAMPLE, MESSAGES, createTestServer, readConfig, readWebhooks, setupAdmin } from './fixtures/exampleApp';
import type { TestServer } from './fixtures/exampleApp';

// Spec §10.9 (DSC-1..DSC-7) against a fake Discord on a loopback port, never the real one.

const NEWS_PATH = '/api/webhooks/123456789012345678/news-token_ABC';
const STAFF_PATH = '/api/webhooks/223456789012345678/staff-token_XYZ';

interface Call { body: Record<string, unknown>; url: string }
let calls: Call[] = [];
/** A canned answer for the next calls, instead of `204 No Content`. */
let canned: ((response: http.ServerResponse) => void) | null = null;

const discord = http.createServer((request, response) => {
  const chunks: Buffer[] = [];
  request.on('data', (chunk: Buffer) => chunks.push(chunk));
  request.on('end', () => {
    calls.push({ body: JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as Record<string, unknown>, url: request.url ?? '' });
    if (canned) { canned(response); return; }
    response.writeHead(204).end();
  });
});

let base = '';
const servers: TestServer[] = [];
before(async () => {
  await new Promise<void>((resolve) => discord.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(discord.address() as AddressInfo).port}`;
});
after(async () => {
  for (const server of servers) await server.close();
  discord.closeAllConnections();
  await new Promise((resolve) => discord.close(resolve));
});
beforeEach(() => {
  calls = [];
  canned = null;
});

const PUBLIC_URL = 'site:\n  publicUrl: https://news.example.org\n';
const ON = `${PUBLIC_URL}discord:\n  news:\n    enabled: true\n  staff:\n    enabled: true\n`;

/** A server with both webhooks on (unless `config` says otherwise) and the Admin, signed in. */
async function world(options: { config?: string; urls?: boolean } = {}) {
  const test = await createTestServer({
    config: options.config ?? ON,
    discordWebhooks: options.urls === false ? { news: null, staff: null } : { news: base + NEWS_PATH, staff: base + STAFF_PATH },
  });
  servers.push(test);
  const cookie = await setupAdmin(test);
  const call = async (_who: 'admin', method: 'GET' | 'POST' | 'PUT', url: string, payload?: object) =>
    test.app.inject({ method, url, headers: { ...CSRF, cookie }, ...(payload ? { payload } : {}) });
  let notes = 0;
  /** Writes a note and queues its message to the staff webhook. Returns its ID. */
  const note = (text = 'A new note'): string => {
    notes += 1;
    const id = `note-${notes}`;
    asOperationOwner(() => {
      test.context.db.prepare('INSERT INTO notes (id, text) VALUES (?, ?)').run(id, text);
      queueDiscordMessage(test.context, { webhook: 'staff', event: 'written', subjectId: id });
    });
    return id;
  };
  return { test, cookie, call, note };
}

interface OutboxEntry { webhook: string; event: string; subject_id: string; status: string; attempts: number; last_error: string; next_attempt_at: string }
const outbox = (test: TestServer) =>
  test.context.db.prepare('SELECT * FROM discord_outbox ORDER BY created_at, rowid').all() as OutboxEntry[];
const silent = { warn: () => {} };
const later = (minutes: number) => new Date(Date.now() + minutes * 60_000);
const auditDump = (test: TestServer) => JSON.stringify(test.context.logs.db.prepare('SELECT * FROM audit_log').all());

describe('the webhook URLs (DSC-1)', () => {
  it('accepts Discord webhooks over https, and http to a loopback host for tests', () => {
    for (const url of [
      'https://discord.com/api/webhooks/123/abc_DEF-9',
      'https://discordapp.com/api/webhooks/123/abc',
      'http://127.0.0.1:4183/api/webhooks/1/x',
      'http://localhost/api/webhooks/1/x',
    ]) assert.equal(checkDiscordWebhookUrl(url), true, url);
  });

  it('refuses other hosts, schemes, ports, credentials, queries, fragments and paths', () => {
    for (const url of [
      'not a url',
      'http://discord.com/api/webhooks/123/abc',
      'https://discord.com:8443/api/webhooks/123/abc',
      'https://evil.example/api/webhooks/123/abc',
      'https://discord.com.evil.example/api/webhooks/123/abc',
      'https://user:pass@discord.com/api/webhooks/123/abc',
      'https://discord.com/api/webhooks/123/abc?wait=true',
      'https://discord.com/api/webhooks/123/abc?',
      'https://discord.com/api/webhooks/123/abc#x',
      'https://discord.com/api/webhooks/123/abc/slack',
      'https://discord.com/api/webhooks/abc/abc',
      'http://10.0.0.1/api/webhooks/1/x',
    ]) assert.equal(checkDiscordWebhookUrl(url), false, url);
  });

  it('reads both variables, empty meaning unset, and refuses a bad value naming the variable, never the value', () => {
    assert.deepEqual(readWebhooks({}), { news: null, staff: null });
    assert.deepEqual(readWebhooks({ AGT_EXAMPLE_DISCORD_NEWS_WEBHOOK_URL: ' ', AGT_EXAMPLE_DISCORD_STAFF_WEBHOOK_URL: 'https://discord.com/api/webhooks/1/x' }),
      { news: null, staff: 'https://discord.com/api/webhooks/1/x' });
    assert.throws(() => readWebhooks({ AGT_EXAMPLE_DISCORD_STAFF_WEBHOOK_URL: 'https://evil.example/secret-token' }), (error: Error) => {
      assert.match(error.message, /^AGT_EXAMPLE_DISCORD_STAFF_WEBHOOK_URL is not a Discord webhook URL/);
      assert.equal(error.message.includes('secret-token'), false);
      return true;
    });
  });

  it('limits discord.timeoutSeconds to 1–30 and refuses unknown keys', () => {
    assert.doesNotThrow(() => readConfig('discord:\n  timeoutSeconds: 30\n'));
    assert.throws(() => readConfig('discord:\n  timeoutSeconds: 0\n'), ConfigError);
    assert.throws(() => readConfig('discord:\n  timeoutSeconds: 31\n'), ConfigError);
    assert.throws(() => readConfig('discord:\n  webhookUrl: https://discord.com/api/webhooks/1/x\n'), ConfigError);
  });
});

describe('the status (DSC-1, DSC-5)', () => {
  it('is off by default and names what is missing', async () => {
    const { call } = await world({ config: '', urls: false });
    const off = { enabled: false, available: false, missing: ['webhookUrl', 'publicUrl'], counts: { pending: 0, sent: 0, failed: 0 } };
    assert.deepEqual((await call('admin', 'GET', '/api/admin/discord')).json(), { webhooks: [{ name: 'news', ...off }, { name: 'staff', ...off }], failed: [] });
  });

  it('needs the Admin, and never shows the webhook URLs', async () => {
    const { test, call } = await world();
    assert.equal((await test.app.inject({ method: 'GET', url: '/api/admin/discord' })).statusCode, 401);
    const response = await call('admin', 'GET', '/api/admin/discord');
    assert.deepEqual(response.json().webhooks.map((webhook: { available: boolean }) => webhook.available), [true, true]);
    assert.equal(response.body.includes('token'), false);
    assert.equal((await call('admin', 'GET', '/api/admin/settings')).body.includes('token'), false);
  });

  it('warns at startup for each webhook that is on but not available, never with a value', async () => {
    const { test } = await world({ config: 'discord:\n  staff:\n    enabled: true\n', urls: false });
    const warnings: { data: Record<string, unknown>; message: string }[] = [];
    const log = { info: () => {}, warn: (data: Record<string, unknown>, message: string) => warnings.push({ data, message }) };
    logStartup(log as never, EXAMPLE, test.context, { migrations: [], logMigrations: [], address: 'http://127.0.0.1:8099' });
    const discordWarnings = warnings.filter((entry) => entry.message.startsWith('Discord'));
    assert.deepEqual(discordWarnings.map((entry) => entry.message),
      ['Discord (staff) is on but not available: set AGT_EXAMPLE_DISCORD_STAFF_WEBHOOK_URL, site.publicUrl.']);
    assert.equal(discordWarnings[0].data.source, 'config');
  });
});

describe('the messages (DSC-3)', () => {
  const site = { publicUrl: 'https://news.example.org', title: 'Example' };
  interface Embed { title: string; url?: string; description: string; image?: { url: string }; fields?: { name: string; value: string; inline: boolean }[]; footer?: { text: string } }
  const message: DiscordMessage = { title: 'Crash **landing** @everyone', text: '# Big [Click](https://evil.example) <@123> :smile:', link: { label: 'Read', path: '/?note=1' } };
  const embedOf = (value: DiscordMessage, from = site) => (discordPayload(value, from) as { embeds: [Embed] }).embeds[0];

  it('are one embed with the text kept literal, an absolute link and no mentions', () => {
    assert.deepEqual((discordPayload(message, site) as { allowed_mentions: unknown }).allowed_mentions, { parse: [] });
    assert.deepEqual(embedOf(message), {
      title: 'Crash \\*\\*landing\\*\\* \\@everyone',
      url: 'https://news.example.org/?note=1',
      description: '\\# Big \\[Click\\]\\(https\\://evil.example\\) \\<\\@123\\> \\:smile\\:\n\n[Read](https://news.example.org/?note=1)',
      footer: { text: 'Example' },
    });
  });

  it('carry the site\'s title when they have none', () => {
    const embed = embedOf({ ...message, title: undefined });
    assert.deepEqual([embed.title, embed.url, embed.footer], ['Example', undefined, undefined]);
  });

  it('show an uploaded or https image only, and leave out a fact without a value', () => {
    assert.deepEqual(embedOf({ ...message, image: '/uploads/5f1c2a54.png' }).image, { url: 'https://news.example.org/uploads/5f1c2a54.png' });
    assert.deepEqual(embedOf({ ...message, image: 'https://images.example/x.png' }).image, { url: 'https://images.example/x.png' });
    for (const image of ['http://insecure.example/x.png', '/uploads/../x.png', null]) assert.equal(embedOf({ ...message, image }).image, undefined);
    assert.deepEqual(embedOf({ ...message, fields: [{ name: 'Date', value: '2026-06-20' }, { name: 'Place', value: ' ' }, { name: 'Kind', value: '*new*', inline: false }] }).fields,
      [{ name: 'Date', value: '2026\\-06\\-20', inline: true }, { name: 'Kind', value: '\\*new\\*', inline: false }]);
  });

  it('are cut to Discord\'s limits, keeping the whole link and every escape', () => {
    const embed = embedOf({ ...message, title: 'T'.repeat(300), text: '*'.repeat(5000), link: { label: 'Read', path: '/?note=(1)' } }, { ...site, title: 'S'.repeat(3000) });
    assert.equal([...embed.title].length, 256);
    assert.ok([...embed.description].length <= 4096);
    assert.match(embed.description, /^(\\\*)+…\n\n\[Read\]\(https:\/\/news\.example\.org\/\?note=%281%29\)$/);
    assert.equal([...embed.footer!.text].length, 2048);
  });
});

describe('queueing (DSC-4)', () => {
  const queue = (test: TestServer, message: Parameters<typeof queueDiscordMessage>[1]) => asOperationOwner(() => queueDiscordMessage(test.context, message));

  it('happens only in a data write and while the webhook is available', async () => {
    const { test } = await world({ config: `${PUBLIC_URL}discord:\n  news:\n    enabled: true\n` });
    assert.throws(() => queueDiscordMessage(test.context, { webhook: 'news', event: 'written', subjectId: '1' }), /queueDiscordMessage/);
    assert.equal(queue(test, { webhook: 'news', event: 'written', subjectId: '1' }), true);
    assert.equal(queue(test, { webhook: 'staff', event: 'written', subjectId: '1' }), false, 'turned off');
  });

  it('takes a message marked once only once, even after it was sent', async () => {
    const { test } = await world();
    const message = { webhook: 'news', event: 'written', subjectId: '1', once: true };
    assert.equal(queue(test, message), true);
    asOperationOwner(() => test.context.db.prepare("UPDATE discord_outbox SET status = 'sent'").run());
    assert.equal(queue(test, message), false);
    assert.equal(queue(test, { ...message, subjectId: '2' }), true);
    assert.equal(queue(test, { ...message, webhook: 'staff', once: false }), true);
    assert.equal(queue(test, { ...message, webhook: 'staff', once: false }), true);
  });

  it('forgets the messages of deleted content, and gives up what a restore brings back', async () => {
    const { test, note } = await world();
    const gone = note();
    const kept = note();
    asOperationOwner(() => deleteDiscordMessages(test.context.db, gone));
    assert.deepEqual(outbox(test).map((row) => row.subject_id), [kept]);
    asOperationOwner(() => giveUpRestoredMessages(test.context.db));
    assert.deepEqual(outbox(test).map((row) => [row.status, row.last_error]), [['failed', 'restored']]);
    assert.equal(await sendDueMessages(test.context, MESSAGES, silent), 0);
    assert.equal(calls.length, 0);
  });
});

describe('the sender (DSC-2, DSC-4)', () => {
  it('sends each due message to its webhook once', async () => {
    const { test, note } = await world();
    const id = note();
    asOperationOwner(() => queueDiscordMessage(test.context, { webhook: 'news', event: 'written', subjectId: id }));
    assert.equal(await sendDueMessages(test.context, MESSAGES, silent), 2);
    assert.deepEqual(calls.map((call) => call.url).sort(), [NEWS_PATH, STAFF_PATH].sort());
    assert.deepEqual(outbox(test).map((row) => row.status), ['sent', 'sent']);
    assert.equal(await sendDueMessages(test.context, MESSAGES, silent, later(600)), 0);
    assert.equal(calls.length, 2);
  });

  it('drops a message that may no longer be sent, without sending it', async () => {
    const { test, note } = await world();
    note('');
    assert.equal(await sendDueMessages(test.context, MESSAGES, silent), 0);
    assert.equal(calls.length, 0);
    assert.deepEqual(outbox(test), []);
  });

  it('claims a message before sending and records an accepted send after a backup longer than the write wait, never sending it twice', async () => {
    const { test, note } = await world();
    note();
    const lock = test.context.operation;
    lock.writeWaitMs = 50;
    let claimed: OutboxEntry | undefined;
    canned = (response) => {
      // While Discord answers: the row is already claimed, and a backup starts that outlasts the write wait.
      [claimed] = outbox(test);
      lock.state = 'backup';
      response.writeHead(204).end();
      setTimeout(() => { lock.state = 'idle'; }, 300);
    };
    const start = Date.now();
    assert.equal(await sendDueMessages(test.context, MESSAGES, silent), 1);
    assert.equal(claimed!.attempts, 1);
    assert.ok(Date.parse(claimed!.next_attempt_at) - start >= 59_000, 'claimed until after the backoff');
    assert.ok(Date.now() - start >= 300, 'the result waited for the backup');
    assert.deepEqual(outbox(test).map((row) => [row.status, row.attempts]), [['sent', 1]]);
    canned = null;
    assert.equal(await sendDueMessages(test.context, MESSAGES, silent, later(24 * 60)), 0);
    assert.equal(calls.length, 1, 'posted once');
  });

  it('gives up a webhook\'s waiting messages once it is turned off, so turning it on again posts no old news', async () => {
    const { test, call, note } = await world({ config: PUBLIC_URL });
    assert.equal((await call('admin', 'PUT', '/api/admin/settings', { values: { 'discord.staff.enabled': true } })).statusCode, 200);
    note();
    assert.equal((await call('admin', 'PUT', '/api/admin/settings', { values: { 'discord.staff.enabled': false } })).statusCode, 200);
    assert.equal(await sendDueMessages(test.context, MESSAGES, silent), 0);
    assert.deepEqual(outbox(test).map((row) => [row.status, row.last_error]), [['failed', 'unavailable']]);
    assert.equal((await call('admin', 'PUT', '/api/admin/settings', { values: { 'discord.staff.enabled': true } })).statusCode, 200);
    assert.equal(await sendDueMessages(test.context, MESSAGES, silent), 0);
    assert.equal(calls.length, 0);
  });

  it('gives up waiting messages when site.publicUrl is removed, so setting it again posts no old news', async () => {
    const { test, note } = await world();
    note();
    test.context.config.publicUrl = null;
    assert.equal(await sendDueMessages(test.context, MESSAGES, silent), 0);
    assert.deepEqual(outbox(test).map((row) => [row.status, row.last_error]), [['failed', 'unavailable']]);
    test.context.config.publicUrl = 'https://news.example.org';
    assert.equal(await sendDueMessages(test.context, MESSAGES, silent), 0);
    assert.equal(calls.length, 0);
  });

  it('records the result when the write wait runs out just as the backup ends, never sending it twice', async () => {
    const { test, note } = await world();
    note();
    const lock = test.context.operation;
    const real = lock.withDataWrite.bind(lock);
    let writes = 0;
    lock.withDataWrite = (async <T>(fn: () => T | Promise<T>): Promise<T> => {
      writes += 1;
      // The claim goes through; the result's first write times out as the backup ends: the lock already reads idle.
      if (writes === 2) throw maintenanceError();
      return real(fn);
    }) as typeof lock.withDataWrite;
    assert.equal(await sendDueMessages(test.context, MESSAGES, silent), 1);
    assert.equal(writes, 3, 'the result was written on the second try');
    assert.deepEqual(outbox(test).map((row) => [row.status, row.attempts]), [['sent', 1]]);
    assert.equal(await sendDueMessages(test.context, MESSAGES, silent, later(24 * 60)), 0);
    assert.equal(calls.length, 1, 'posted once');
  });

  it('ends a run once a backup or restore begins, and leaves the result to a restore that has begun', async () => {
    const { test, note } = await world();
    note('First');
    note('Second');
    const lock = test.context.operation;
    canned = (response) => {
      lock.state = 'restore';
      response.writeHead(204).end();
    };
    assert.equal(await sendDueMessages(test.context, MESSAGES, silent), 1, 'Discord took the first');
    lock.state = 'idle';
    assert.equal(calls.length, 1, 'the second message waits for a later run');
    assert.deepEqual(outbox(test).map((row) => [row.status, row.attempts]), [['pending', 1], ['pending', 0]]);
  });

  it('retries with backoff, then gives up after the 5th send with a warning that never holds the URL or answer', async () => {
    const { test, cookie, note } = await world();
    note();
    canned = (response) => response.writeHead(500, { 'content-type': 'application/json' }).end('{"message":"secret detail"}');
    const warnings: { data: Record<string, unknown>; message: string }[] = [];
    const log = { warn: (data: Record<string, unknown>, message: string) => warnings.push({ data, message }) };
    const start = Date.now();
    await sendDueMessages(test.context, MESSAGES, log);
    let [row] = outbox(test);
    assert.deepEqual([row.status, row.attempts, row.last_error], ['pending', 1, 'http_500']);
    const wait = Date.parse(row.next_attempt_at) - start;
    assert.ok(wait >= 59_000 && wait <= 62_000, String(wait));
    await sendDueMessages(test.context, MESSAGES, log);
    assert.equal(calls.length, 1, 'not due yet');
    for (let attempt = 2; attempt <= DISCORD_MAX_ATTEMPTS; attempt += 1) await sendDueMessages(test.context, MESSAGES, log, later(24 * 60));
    [row] = outbox(test);
    assert.deepEqual([row.status, row.attempts], ['failed', DISCORD_MAX_ATTEMPTS]);
    assert.equal(calls.length, DISCORD_MAX_ATTEMPTS);
    assert.equal(warnings.length, 1);
    assert.equal(warnings[0].data.source, 'discord');
    const text = JSON.stringify(warnings);
    assert.equal(text.includes('token') || text.includes('secret detail') || text.includes('127.0.0.1'), false);
    assert.deepEqual([1, 2, 3, 4, 10].map(backoffSeconds), [60, 120, 240, 480, 3600]);
    await sendDueMessages(test.context, MESSAGES, log, later(24 * 60));
    assert.equal(calls.length, DISCORD_MAX_ATTEMPTS, 'nothing more is tried');
    const status = (await test.app.inject({ method: 'GET', url: '/api/admin/discord', headers: { cookie } })).json();
    assert.deepEqual(status.failed.map((entry: { webhook: string; event: string; subjectTitle: string; error: string; attempts: number }) =>
      [entry.webhook, entry.event, entry.subjectTitle, entry.error, entry.attempts]),
      [['staff', 'written', 'A new note', 'http_500', DISCORD_MAX_ATTEMPTS]]);
    assert.deepEqual(status.webhooks[1].counts, { pending: 0, sent: 0, failed: 1 });
  });

  it('honours retry_after on 429, else Retry-After, and stops the webhook\'s run', async () => {
    const { test, note } = await world();
    note();
    note('Second');
    canned = (response) => response.writeHead(429, { 'content-type': 'application/json' }).end('{"message":"You are being rate limited.","retry_after":42.5}');
    const start = Date.now();
    await sendDueMessages(test.context, MESSAGES, silent);
    assert.equal(calls.length, 1);
    const rows = outbox(test);
    assert.equal(rows[0].last_error, 'rate_limited');
    const wait = Date.parse(rows[0].next_attempt_at) - start;
    assert.ok(wait >= 42_000 && wait <= 45_000, String(wait));
    assert.equal(rows[1].attempts, 0);

    canned = (response) => response.writeHead(429, { 'retry-after': '7' }).end('not json');
    assert.deepEqual(await new DiscordClient(base + STAFF_PATH, 5).send({}), { ok: false, reason: 'rate_limited', retryAfterSeconds: 7 });
    canned = (response) => response.writeHead(429).end();
    assert.deepEqual(await new DiscordClient(base + STAFF_PATH, 5).send({}), { ok: false, reason: 'rate_limited', retryAfterSeconds: 60 });
  });

  it('maps timeouts, redirects, large answers and unreachable hosts to reason codes, following no redirect', async () => {
    const client = (timeout = 5, url = base + NEWS_PATH) => new DiscordClient(url, timeout);
    canned = (response) => { setTimeout(() => response.writeHead(204).end(), 1500); };
    assert.deepEqual(await client(1).send({}), { ok: false, reason: 'timeout' });
    canned = (response) => response.writeHead(302, { location: `${base}/elsewhere` }).end();
    calls = [];
    assert.deepEqual(await client().send({}), { ok: false, reason: 'network' });
    assert.equal(calls.length, 1, 'the redirect is not followed');
    canned = (response) => response.writeHead(200, { 'content-type': 'application/json' }).end('x'.repeat(70 * 1024));
    assert.deepEqual(await client().send({}), { ok: false, reason: 'network' });
    assert.deepEqual(await client(5, 'http://127.0.0.1:1/api/webhooks/1/x').send({}), { ok: false, reason: 'network' });
    canned = (response) => response.writeHead(404).end();
    assert.deepEqual(await client().send({}), { ok: false, reason: 'http_404' });
    canned = null;
    assert.deepEqual(await client().send({}), { ok: true });
  });
});

describe('the test message (DSC-5, DSC-6)', () => {
  it('needs the Admin, the CSRF header and an available webhook', async () => {
    const { test, cookie, call } = await world({ config: `${PUBLIC_URL}discord:\n  staff:\n    enabled: true\n` });
    assert.equal((await test.app.inject({ method: 'POST', url: '/api/admin/discord/test', headers: CSRF, payload: { webhook: 'staff' } })).statusCode, 401);
    assert.equal((await test.app.inject({ method: 'POST', url: '/api/admin/discord/test', headers: { cookie }, payload: { webhook: 'staff' } })).statusCode, 403);
    assert.equal((await call('admin', 'POST', '/api/admin/discord/test', { webhook: 'other' })).statusCode, 400);
    const off = await call('admin', 'POST', '/api/admin/discord/test', { webhook: 'news' });
    assert.equal(off.statusCode, 409);
    assert.equal(off.json().error, 'discord_unavailable');
    assert.equal(calls.length, 0);
  });

  it('sends one message now and reports the result, audited without the URL', async () => {
    const { test, call } = await world();
    const sent = await call('admin', 'POST', '/api/admin/discord/test', { webhook: 'news' });
    assert.equal(sent.statusCode, 200, sent.body);
    assert.deepEqual(sent.json(), { sent: true, error: null });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, NEWS_PATH);
    assert.deepEqual((calls[0].body as { allowed_mentions: unknown }).allowed_mentions, { parse: [] });
    canned = (response) => response.writeHead(404).end();
    assert.deepEqual((await call('admin', 'POST', '/api/admin/discord/test', { webhook: 'staff' })).json(), { sent: false, error: 'http_404' });
    const audit = auditDump(test);
    assert.match(audit, /discord\/test/);
    assert.match(audit, /http_404/);
    assert.equal(audit.includes('token') || audit.includes('127.0.0.1:'), false);
    assert.deepEqual(outbox(test), [], 'test messages are not queued');
  });
});
