import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, beforeEach, describe, it } from 'node:test';
import type { MemberRole, SecurityLevel } from '@agt/core/lib/members';
import { asOperationOwner } from '@agt/core/server/dataWrite';
import { logStartup } from '@agt/core/server/startup';
import { sendDueMessages } from '@agt/discord/server/sender';
import { discordPayload } from '@agt/discord/server/message';
import type { Article as PublicArticle } from '../../src/lib/articles';
import { daysBefore, utcToday } from '../../src/lib/articles';
import { DISPATCH } from '../app';
import { ArticleService } from '../articleWorkflow';
import { DISCORD_MESSAGES, announcement, staffMessage } from '../discord';
import { deleteArticlePermanently, listCategories } from '../repository';
import { CSRF, createMember, createTestServer, memberCookie, multipart, setupAdmin } from './helpers';
import type { TestServer } from './helpers';

// What Dispatch posts to Discord (#11, docs/PLAN.md §7) and that it wires up the library, whose own tests cover the client,
// the sender and the Admin's routes; against a fake Discord on a loopback port, never the real one.

const ANNOUNCE_PATH = '/api/webhooks/123456789012345678/announce-token_ABC';
const STAFF_PATH = '/api/webhooks/223456789012345678/staff-token_XYZ';

interface Call { body: Record<string, unknown>; headers: http.IncomingHttpHeaders; url: string }
let calls: Call[] = [];
/** A canned answer for the next calls, instead of `204 No Content`. */
let canned: ((response: http.ServerResponse) => void) | null = null;

const discord = http.createServer((request, response) => {
  const chunks: Buffer[] = [];
  request.on('data', (chunk: Buffer) => chunks.push(chunk));
  request.on('end', () => {
    calls.push({ body: JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as Record<string, unknown>, headers: request.headers, url: request.url ?? '' });
    if (canned) { canned(response); return; }
    response.writeHead(204).end();
  });
});

let base = '';
before(async () => {
  await new Promise<void>((resolve) => discord.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(discord.address() as AddressInfo).port}`;
});
after(async () => {
  discord.closeAllConnections();
  await new Promise((resolve) => discord.close(resolve));
});
beforeEach(() => {
  calls = [];
  canned = null;
});

const servers: TestServer[] = [];
after(async () => { for (const server of servers) await server.close(); });

const PUBLIC_URL = 'site:\n  publicUrl: https://news.example.org\n';
const ON = `${PUBLIC_URL}discord:\n  announce:\n    enabled: true\n  staff:\n    enabled: true\n`;
const today = utcToday();
const tomorrow = daysBefore(today, -1);

interface Article { id: string; status: string; version: number; revision: { version: number } | null }

/** A server with Discord on (unless `config` says otherwise), the Admin, a Reporter and an Editor, signed in. */
async function world(options: { config?: string; urls?: boolean } = {}) {
  const test = await createTestServer({
    config: options.config ?? ON,
    discordWebhooks: options.urls === false ? {} : { announce: base + ANNOUNCE_PATH, staff: base + STAFF_PATH },
  });
  servers.push(test);
  const admin = await setupAdmin(test);
  const cookies: Record<string, string> = { admin };
  for (const [username, role] of [['reporter', 'Reporter'], ['editor', 'Editor']] as [string, MemberRole][]) {
    await createMember(test, { username, displayName: `${role} ${username}`, role, securityLevel: 1 as SecurityLevel });
    cookies[username] = await memberCookie(test, username);
  }
  const category = listCategories(test.context.db)[0].id;
  const call = async (who: string, method: 'GET' | 'POST' | 'PUT', url: string, payload?: object) => test.app.inject({
    method, url: who === 'admin' ? url.replace('/api/member/', '/api/admin/') : url,
    headers: { ...CSRF, cookie: cookies[who] }, ...(payload ? { payload } : {}),
  });
  const ok = async (response: Awaited<ReturnType<typeof call>>, status = 200): Promise<Article> => {
    assert.equal(response.statusCode, status, response.body);
    return response.json().article ?? response.json();
  };
  const submitted = async (title = 'Crash landing on Eissentam'): Promise<Article> => {
    const draft = await ok(await call('reporter', 'POST', '/api/member/articles', { title, body: 'The **whole** story.', summary: 'A short summary.', releaseDate: today, categoryId: category }), 201);
    return ok(await call('reporter', 'POST', `/api/member/articles/${draft.id}/submit`, { version: draft.version }));
  };
  const approve = async (article: Article, extra: Record<string, unknown> = {}): Promise<Article> =>
    ok(await call('editor', 'POST', `/api/member/articles/${article.id}/approve`, {
      version: article.version, securityLevel: 0, releaseDate: today, categoryId: category, civilizationId: null, announce: true, ...extra,
    }));
  return { test, call, cookies, ok, submitted, approve };
}

interface OutboxEntry { webhook: string; event: string; subject_id: string; status: string; attempts: number; last_error: string; next_attempt_at: string }
const outbox = (test: TestServer) =>
  test.context.db.prepare('SELECT * FROM discord_outbox ORDER BY created_at, rowid').all() as OutboxEntry[];
const events = (test: TestServer) => outbox(test).map((row) => `${row.webhook}:${row.event}`);
const silent = { warn: () => {} };
const later = (minutes: number) => new Date(Date.now() + minutes * 60_000);

describe('the Admin\'s view (DSC-1, DSC-5)', () => {
  it('has both webhooks, off by default, and names their variables at startup', async () => {
    const { call } = await world({ config: '', urls: false });
    const status = (await call('admin', 'GET', '/api/admin/discord')).json();
    assert.deepEqual(status.webhooks.map((webhook: { name: string; enabled: boolean }) => [webhook.name, webhook.enabled]), [['announce', false], ['staff', false]]);

    const { test } = await world({ config: 'discord:\n  announce:\n    enabled: true\n  staff:\n    enabled: true\n', urls: false });
    const warnings: string[] = [];
    logStartup({ info: () => {}, warn: (_data: unknown, message: string) => warnings.push(message) } as never, DISPATCH, test.context,
      { migrations: [], logMigrations: [], address: 'http://127.0.0.1:8084' });
    assert.deepEqual(warnings.filter((message) => message.startsWith('Discord')), [
      'Discord (announce) is on but not available: set AGT_DISPATCH_DISCORD_ANNOUNCE_WEBHOOK_URL, site.publicUrl.',
      'Discord (staff) is on but not available: set AGT_DISPATCH_DISCORD_STAFF_WEBHOOK_URL, site.publicUrl.',
    ]);
  });

  it('names the article of a message given up', async () => {
    const { test, call, submitted } = await world();
    const article = await submitted();
    asOperationOwner(() => test.context.db.prepare("UPDATE discord_outbox SET status = 'failed', last_error = 'http_500'").run());
    const [failed] = (await call('admin', 'GET', '/api/admin/discord')).json().failed;
    assert.deepEqual([failed.webhook, failed.event, failed.subjectId, failed.subjectTitle, failed.error],
      ['staff', 'submitted', article.id, 'Crash landing on Eissentam', 'http_500']);
  });
});

describe('queueing (plan §7, DSC-4)', () => {
  it('queues one announcement when a level-0 article with Announce on Discord goes live, never again', async () => {
    const { test, call, ok, submitted, approve } = await world();
    const article = await approve(await submitted());
    assert.equal(article.status, 'published');
    assert.deepEqual(events(test), ['staff:submitted', 'announce:published']);
    const down = await ok(await call('editor', 'POST', `/api/member/articles/${article.id}/unpublish`, { version: article.version }));
    await ok(await call('editor', 'POST', `/api/member/articles/${article.id}/republish`, { version: down.version }));
    assert.deepEqual(events(test), ['staff:submitted', 'announce:published'], 'republishing never announces again');
  });

  it('announces nothing without the tick, above level 0, or while the webhook is not available', async () => {
    const { test, submitted, approve } = await world();
    await approve(await submitted(), { announce: false });
    await approve(await submitted(), { announce: false, securityLevel: 1 });
    assert.deepEqual(events(test), ['staff:submitted', 'staff:submitted']);

    const off = await world({ config: PUBLIC_URL });
    await off.approve(await off.submitted());
    assert.deepEqual(events(off.test), []);
    const noUrl = await world({ urls: false });
    await noUrl.approve(await noUrl.submitted());
    assert.deepEqual(events(noUrl.test), []);
  });

  it('announces a scheduled article when the job publishes it, or when an Editor publishes it now', async () => {
    const { test, call, ok, submitted, approve } = await world();
    const scheduled = await approve(await submitted(), { releaseDate: tomorrow });
    assert.equal(scheduled.status, 'scheduled');
    assert.deepEqual(events(test), ['staff:submitted']);
    assert.equal(asOperationOwner(() => new ArticleService(test.context).publishDue(tomorrow)), 1);
    assert.deepEqual(events(test), ['staff:submitted', 'announce:published']);

    const other = await approve(await submitted('Another landing'), { releaseDate: tomorrow });
    await ok(await call('editor', 'POST', `/api/member/articles/${other.id}/publish-now`, { version: other.version }));
    assert.deepEqual(outbox(test).filter((row) => row.webhook === 'announce').map((row) => row.subject_id), [scheduled.id, other.id]);
  });

  it('tells Editors of submissions, new or resent proposed edits and deletion requests, not of every save', async () => {
    const { test, call, ok, submitted, approve } = await world();
    const sent = await submitted();
    const back = await ok(await call('editor', 'POST', `/api/member/articles/${sent.id}/request-changes`, { version: sent.version, note: 'More detail.' }));
    await ok(await call('reporter', 'POST', `/api/member/articles/${back.id}/submit`, { version: back.version }));
    assert.deepEqual(events(test), ['staff:submitted', 'staff:submitted'], 'a resubmission waits for review again');

    const live = await approve(await submitted('Live article'), { announce: false });
    outboxReset(test);
    const edit = await ok(await call('reporter', 'PUT', `/api/member/articles/${live.id}/revision`, { version: live.version, title: 'Better title', body: 'New body' }));
    assert.deepEqual(events(test), [], 'saving a proposed edit sends nothing');
    const proposed = await ok(await call('reporter', 'POST', `/api/member/articles/${live.id}/revision/submit`, { revisionVersion: edit.revision!.version }));
    const saved = await ok(await call('reporter', 'PUT', `/api/member/articles/${live.id}/revision`, {
      version: proposed.version, revisionVersion: proposed.revision!.version, title: 'Better title again', body: 'New body',
    }));
    assert.deepEqual(events(test), ['staff:revision'], 'saving a proposed edit still waiting sends nothing');
    const returned = await ok(await call('editor', 'POST', `/api/member/articles/${live.id}/revision/request-changes`, { revisionVersion: saved.revision!.version, note: 'Shorter' }));
    const improved = await ok(await call('reporter', 'PUT', `/api/member/articles/${live.id}/revision`, {
      version: returned.version, revisionVersion: returned.revision!.version, title: 'Best title', body: 'New body',
    }));
    const resent = await ok(await call('reporter', 'POST', `/api/member/articles/${live.id}/revision/submit`, { revisionVersion: improved.revision!.version }));
    assert.deepEqual(events(test), ['staff:revision', 'staff:revision']);
    const accepted = await ok(await call('editor', 'POST', `/api/member/articles/${live.id}/revision/accept`, { revisionVersion: resent.revision!.version }));
    await ok(await call('reporter', 'POST', `/api/member/articles/${live.id}/request-deletion`, { version: accepted.version, reason: 'Wrong system' }));
    assert.deepEqual(events(test), ['staff:revision', 'staff:revision', 'staff:deletion_request']);
  });
});

function outboxReset(test: TestServer) {
  asOperationOwner(() => test.context.db.prepare('DELETE FROM discord_outbox').run());
}

describe('the messages (DSC-3)', () => {
  const site = { publicUrl: 'https://news.example.org', title: 'AGT Dispatch' };
  const article: PublicArticle = {
    id: '7c9e6679-7425-40de-944b-e07fc1f90ae7', title: 'Crash landing', summary: 'A short summary',
    releaseDate: '2026-06-20', location: 'Euclid', category: { id: 'c', name: 'Events' }, civilization: null, author: { id: null, name: 'R' },
    securityLevel: 0, pinned: false, lastEditedAt: null, body: 'The secret body.', publishedAt: '2026-06-20T00:00:00.000Z',
    cover: { url: '/uploads/5f1c2a54-7a3f-4f55-9d4b-1c2f3a4b5c6d.png', alt: 'A ship' },
  };
  interface Embed { title: string; url: string; description: string; image: { url: string }; fields: { name: string; value: string }[]; footer: { text: string } }
  const embedOf = (message: Parameters<typeof discordPayload>[0]) => (discordPayload(message, site) as { embeds: [Embed] }).embeds[0];

  it('announces an article with public fields, its cover and a link, never its body', () => {
    const embed = embedOf(announcement(article));
    assert.equal(embed.title, 'Crash landing');
    assert.equal(embed.url, `https://news.example.org/?article=${article.id}`);
    assert.equal(embed.description, `A short summary\n\n[Read the article](https://news.example.org/?article=${article.id})`);
    assert.equal(embed.image.url, 'https://news.example.org/uploads/5f1c2a54-7a3f-4f55-9d4b-1c2f3a4b5c6d.png');
    assert.deepEqual(embed.fields.map((field) => field.name), ['Earth date', 'AGT date', 'Category']);
    assert.equal(embed.footer.text, 'AGT Dispatch');
    assert.equal(JSON.stringify(embed).includes('secret body'), false);
  });

  it('tells staff only the kind, level, category and a link to the queue', () => {
    const record = { securityLevel: null, suggestedLevel: 3, category: { id: 'c', name: 'Events' } } as const;
    const text = (event: 'submitted' | 'revision' | 'deletion_request') => embedOf(staffMessage(record, event)).description;
    // Discord shows an escaped hyphen as a hyphen.
    assert.equal(text('submitted'), 'A level\\-3 article in Events is waiting for review.\n\n[Open the queue](https://news.example.org/?page=review)');
    assert.equal(text('revision'), 'A proposed edit of a level\\-3 article in Events is waiting for review.\n\n[Open the queue](https://news.example.org/?page=review)');
    assert.equal(text('deletion_request'), 'A deletion request for a level\\-3 article in Events is waiting.\n\n[Open the queue](https://news.example.org/?page=deletions)');
  });
});

describe('sending (DSC-4)', () => {
  it('sends each due message to its webhook once, staff without the title', async () => {
    const { test, submitted, approve } = await world();
    const waiting = await submitted();
    assert.equal(await sendDueMessages(test.context, DISCORD_MESSAGES, silent), 1, 'the submission, while it waits');
    const article = await approve(waiting);
    assert.equal(await sendDueMessages(test.context, DISCORD_MESSAGES, silent), 1, 'the announcement');
    assert.deepEqual(calls.map((call) => call.url).sort(), [ANNOUNCE_PATH, STAFF_PATH].sort());
    const staff = calls.find((call) => call.url === STAFF_PATH)!;
    assert.equal(JSON.stringify(staff.body).includes('Crash landing'), false);
    const announce = calls.find((call) => call.url === ANNOUNCE_PATH)!;
    assert.equal((announce.body as { embeds: { title: string }[] }).embeds[0].title, 'Crash landing on Eissentam');
    assert.equal(announce.headers['content-type'], 'application/json');
    assert.deepEqual(outbox(test).map((row) => row.status), ['sent', 'sent']);
    assert.equal(await sendDueMessages(test.context, DISCORD_MESSAGES, silent, later(600)), 0);
    assert.equal(calls.length, 2);
    assert.ok(article.id);
  });

  it('drops a message that may no longer be sent, without sending it', async () => {
    const { test, call, ok, submitted, approve } = await world();
    const article = await approve(await submitted());
    await ok(await call('editor', 'POST', `/api/member/articles/${article.id}/unpublish`, { version: article.version }));
    const current = await ok(await call('editor', 'GET', `/api/member/articles/${article.id}`));
    await ok(await call('admin', 'POST', `/api/member/articles/${article.id}/delete`, { version: current.version }));
    assert.equal(await sendDueMessages(test.context, DISCORD_MESSAGES, silent), 0);
    assert.equal(calls.length, 0);
    assert.deepEqual(outbox(test), [], 'an unpublished announcement and a deleted article\'s staff message are dropped');
  });

  it('drops a staff message whose item no longer waits: withdrawn, decided or declined', async () => {
    const { test, call, ok, submitted, approve } = await world();
    canned = (response) => response.writeHead(500).end();
    const withdrawn = await submitted('Withdrawn');
    const live = await approve(await submitted('Live'), { announce: false });
    const edit = await ok(await call('reporter', 'PUT', `/api/member/articles/${live.id}/revision`, { version: live.version, title: 'Better title', body: 'New body' }));
    const proposed = await ok(await call('reporter', 'POST', `/api/member/articles/${live.id}/revision/submit`, { revisionVersion: edit.revision!.version }));
    await sendDueMessages(test.context, DISCORD_MESSAGES, silent);
    // The approved article's submission was dropped unsent: it no longer waited.
    assert.equal(calls.length, 2, 'a submission and a proposed edit, both refused');
    calls = [];
    canned = null;
    // Meanwhile: the Reporter withdraws one submission, an Editor approves the other and accepts the proposed edit.
    await ok(await call('reporter', 'POST', `/api/member/articles/${withdrawn.id}/withdraw`, { version: withdrawn.version }));
    const accepted = await ok(await call('editor', 'POST', `/api/member/articles/${live.id}/revision/accept`, { revisionVersion: proposed.revision!.version }));
    // A deletion request, declined before its message goes out.
    const requested = await ok(await call('reporter', 'POST', `/api/member/articles/${live.id}/request-deletion`, { version: accepted.version, reason: 'Wrong system' }));
    await ok(await call('admin', 'POST', `/api/member/articles/${live.id}/decline-deletion`, { version: requested.version }));
    assert.equal(await sendDueMessages(test.context, DISCORD_MESSAGES, silent, later(24 * 60)), 0);
    assert.equal(calls.length, 0);
    assert.deepEqual(outbox(test), [], 'every staff message is dropped, unsent');
  });

  it('forgets the messages about an article that is deleted for good', async () => {
    const { test, submitted } = await world();
    const article = await submitted();
    asOperationOwner(() => deleteArticlePermanently(test.context.db, article.id, null));
    assert.deepEqual(outbox(test), []);
  });
});

describe('a restore (DSC-4)', () => {
  it('marks pending messages failed with restored, so a backup never sends old news', async () => {
    const { test, call, cookies, submitted } = await world();
    await submitted();
    const backup = await call('admin', 'GET', '/api/admin/backup');
    assert.equal(backup.statusCode, 200);
    const form = multipart({ action: 'restore' }, [{ name: 'backup', fileName: 'backup.zip', contentType: 'application/zip', data: backup.rawPayload }]);
    const restored = await test.app.inject({ method: 'POST', url: '/api/admin/restore', payload: form.payload, headers: { ...form.headers, ...CSRF, cookie: cookies.admin } });
    assert.equal(restored.statusCode, 200, restored.body);
    assert.deepEqual(outbox(test).map((row) => [row.status, row.last_error]), [['failed', 'restored']]);
    assert.equal(await sendDueMessages(test.context, DISCORD_MESSAGES, silent), 0);
    assert.equal(calls.length, 0);
  });
});
