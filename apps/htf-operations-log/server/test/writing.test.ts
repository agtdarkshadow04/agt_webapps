/** Writing, review, proposed changes and the members' list, through the routes. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { closedAfterTests } from '@agt/core/testing/server';
import { emptyLog } from '../../src/lib/logInput';
import type { LogContent, ManagedLogDetails, ManagedLogPage } from '../../src/lib/logs';
import { CSRF, PNG, createMember, createTestServer, memberCookie, multipart, seedLog, setupAdmin } from './helpers';
import type { TestServer } from './helpers';

const start = closedAfterTests(createTestServer);

const complete = (overrides: Partial<LogContent> = {}): LogContent => ({
  ...emptyLog('2026-06-20'), title: 'HTF Alba Research Academy', body: 'The academy opened its doors.', significance: 'Low', eventType: 'Base',
  region: 'Oimudumu', reportingTraveller: 'Someone Else', mentionedTravellers: 'IGravemind', links: ['https://example.com/academy'], ...overrides,
});

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';
interface Failure { error: string; fields?: { field: string; code: string }[] }

/** Two Travellers (Tess and Ola), an Archivist (Arch) and a Manager (Mona), each signed in. */
async function world() {
  const test = await start();
  const people = { tess: 'Tess Traveller', ola: 'Ola Other', arch: 'IGravemind', mona: 'Mona Manager' };
  type Who = keyof typeof people;
  const roles: Partial<Record<Who, 'Archivist' | 'Manager'>> = { arch: 'Archivist', mona: 'Manager' };
  const cookies = {} as Record<Who, string>;
  const ids = {} as Record<Who, string>;
  for (const who of Object.keys(people) as Who[]) {
    ids[who] = (await createMember(test, { username: who, displayName: people[who], role: roles[who] ?? 'Traveller' })).id;
    cookies[who] = await memberCookie(test, who);
  }
  const call = (who: Who, method: Method, path: string, payload?: object) =>
    test.app.inject({ method, url: `/api/member/logs${path}`, headers: { ...CSRF, cookie: cookies[who] }, ...(payload ? { payload } : {}) });
  type Answer = Awaited<ReturnType<typeof call>>;
  const ok = async (answer: Promise<Answer>) => {
    const { statusCode, body, json } = await answer;
    assert.ok(statusCode < 300, body);
    return (json() as { log: ManagedLogDetails }).log;
  };
  const refused = async (answer: Promise<Answer>, status: number, field?: string, code?: string) => {
    const { statusCode, body, json } = await answer;
    assert.equal(statusCode, status, body);
    const failure = json() as Failure;
    if (field) assert.ok(failure.fields?.some((error) => error.field === field && (!code || error.code === code)), body);
    return failure.error;
  };
  const create = (who: Who, content = complete()) => ok(call(who, 'POST', '', content));
  const step = (who: Who, log: ManagedLogDetails, name: string, note?: string) =>
    call(who, 'POST', `/${log.id}/${name}`, { version: log.version, ...(note === undefined ? {} : { note }) });
  const edit = (who: Who, log: ManagedLogDetails, content: LogContent) => call(who, 'PUT', `/${log.id}`, { version: log.version, ...content });
  const propose = (who: Who, log: ManagedLogDetails, content: LogContent, proposalVersion = log.proposal?.version ?? null) =>
    call(who, 'PUT', `/${log.id}/proposal`, { version: log.version, proposalVersion, ...content });
  const decide = (who: Who, log: ManagedLogDetails, name: string, note?: string) =>
    call(who, 'POST', `/${log.id}/proposal/${name}`, { proposalVersion: log.proposal!.version, ...(note === undefined ? {} : { note }) });
  const get = async (who: Who, id: string) => (await call(who, 'GET', `/${id}`)).json() as ManagedLogDetails;
  const remove = (who: Who, log: ManagedLogDetails) => call(who, 'DELETE', `/${log.id}?version=${log.version}`);
  const list = async (who: Who, query = '') => {
    const answer = await call(who, 'GET', query);
    assert.equal(answer.statusCode, 200, answer.body);
    return answer.json() as ManagedLogPage;
  };
  const counts = async (who: Who) => (await call(who, 'GET', '/counts')).json() as object;
  /** A log of Tess's that is published. */
  const published = async (content = complete()) => ok(step('arch', await ok(step('tess', await create('tess', content), 'submit')), 'publish'));
  return { test, ids, cookies, call, ok, refused, create, step, edit, propose, decide, get, remove, list, counts, published };
}

const read = async ({ app }: TestServer, url: string) => (await app.inject({ method: 'GET', url })).body;
const csv = (test: TestServer) => read(test, '/api/published-logs.csv');
const archive = async (test: TestServer) => (JSON.parse(await read(test, '/api/logs')) as { items: { id: string }[] }).items.map(({ id }) => id);
const actionsOf = (log: ManagedLogDetails) => log.events.map(({ action }) => action);
const auditOf = ({ context }: TestServer) => JSON.stringify(context.logs.db.prepare('SELECT * FROM audit_log').all());

describe('drafts', () => {
  it('may be incomplete, and a Traveller’s have their own name', async () => {
    const { create, call, refused } = await world();
    const draft = await create('tess', { ...emptyLog('2026-06-20'), reportingTraveller: 'Impostor' });
    assert.deepEqual([draft.status, draft.version, draft.reportingTraveller], ['draft', 1, 'Tess Traveller']);
    assert.deepEqual(draft.actions, ['edit', 'submit', 'delete']);
    assert.equal(draft.planetIndex, null, 'not 0, which is a planet');
    assert.deepEqual(actionsOf(draft), ['created']);
    assert.equal((await create('arch')).reportingTraveller, 'Someone Else', 'an Archivist chooses the name');

    await refused(call('tess', 'POST', '', complete({ galaxy: 'Nowhere' })), 400, 'galaxy', 'not_allowed');
    await refused(call('tess', 'POST', '', complete({ startDate: '' })), 400, 'startDate', 'required');
    await refused(call('tess', 'POST', '', complete({ title: '=SUM(1)' })), 400, 'title', 'starts_with_equals');
    await refused(call('tess', 'POST', '', complete({ endDate: '2026-06-19' })), 400, 'endDate', 'end_before_start');
    await refused(call('tess', 'POST', '', { ...complete(), status: 'published' } as LogContent), 400);
  });

  it('are nobody else’s business', async () => {
    const { create, edit, get, remove, refused, list } = await world();
    const draft = await create('tess');
    for (const who of ['ola', 'arch', 'mona'] as const) {
      assert.equal((await get(who, draft.id) as unknown as Failure).error, 'not_found', who);
      await refused(edit(who, draft, complete({ title: 'Hijacked' })), 404);
      await refused(remove(who, draft), 404);
      assert.equal((await list(who)).total, 0, who);
    }
    assert.equal((await get('tess', 'no-uuid') as unknown as Failure).error, 'not_found');
  });

  it('change only at the version that the member has', async () => {
    const { create, edit, step, remove, ok, refused } = await world();
    const draft = await create('tess');
    const edited = await ok(edit('tess', draft, complete({ title: 'HTF Alba Research Academy Opens' })));
    assert.equal(edited.version, 2);
    assert.deepEqual(actionsOf(edited), ['created'], 'an author’s own edits are no history');
    assert.equal(await refused(edit('tess', draft, complete()), 409), 'conflict');
    assert.equal(await refused(step('tess', draft, 'submit'), 409), 'conflict');
    assert.equal(await refused(remove('tess', draft), 409), 'conflict');
  });

  it('show only images that the writer has uploaded, besides those already there', async () => {
    const { test, cookies, create, call, edit, step, ok, refused } = await world();
    const upload = async (cookie: string): Promise<string> => {
      const body = multipart({}, [{ name: 'file', fileName: 'map.png', contentType: 'image/png', data: PNG }]);
      return (await test.app.inject({ method: 'POST', url: '/api/member/uploads', headers: { ...CSRF, cookie, ...body.headers }, payload: body.payload })).json().url;
    };
    const image = (url: string) => ({ url, caption: 'A map', credit: '' });
    const [own, others] = [await upload(cookies.tess), await upload(cookies.ola)];
    await refused(call('tess', 'POST', '', complete({ images: [image(others)] })), 400, 'images.0.url', 'not_allowed');
    await refused(call('tess', 'POST', '', complete({ images: [image(own.replace('.png', '.gif'))] })), 400, 'images.0.url', 'not_allowed');
    const log = await ok(step('tess', await create('tess', complete({ images: [image(own)] })), 'submit'));
    const edited = await ok(edit('arch', log, complete({ images: [image(own)], title: 'The map of the academy' })));
    assert.deepEqual(edited.images, [image(own)], 'a reviewer keeps the author’s image');
    const unused = () => (test.context.db.prepare('SELECT count(*) AS n FROM uploads WHERE unused_since IS NULL').get() as { n: number }).n;
    assert.equal(unused(), 1);
    await ok(edit('arch', edited, complete({ images: [] })));
    assert.equal(unused(), 0, 'an image that no log shows any more is unused');
  });
});

describe('review', () => {
  it('takes a log from a draft to the archive and the CSV', async () => {
    const { test, create, edit, step, get, remove, ok, refused, counts } = await world();
    let log = await create('tess', { ...emptyLog('2026-06-20'), title: 'Unfinished draft' });
    await refused(step('tess', log, 'submit'), 400, 'body', 'required');
    log = await ok(step('tess', await ok(edit('tess', log, complete())), 'submit'));
    assert.deepEqual(log.actions, ['edit', 'withdraw', 'delete']);
    assert.deepEqual(await counts('arch'), { changesRequested: 0, review: 1 });
    assert.deepEqual(await counts('tess'), { changesRequested: 0, review: null });
    assert.deepEqual(await archive(test), []);
    for (const name of ['publish', 'request-changes', 'reject', 'unpublish']) {
      await refused(step('tess', log, name, name === 'publish' ? undefined : 'x'), 403);
      await refused(step('ola', log, name, name === 'publish' ? undefined : 'x'), 404);
    }

    await refused(step('arch', log, 'request-changes', '  '), 400, 'note', 'required');
    await refused(step('arch', log, 'request-changes', 'x'.repeat(2001)), 400, 'note', 'too_long');
    log = await ok(step('arch', log, 'request-changes', 'Please add the system.'));
    assert.deepEqual(await counts('tess'), { changesRequested: 1, review: null });
    const { action, note, actorName } = (await get('tess', log.id)).events.at(-1)!;
    assert.deepEqual([action, note, actorName], ['changes_requested', 'Please add the system.', 'IGravemind']);

    log = await ok(step('tess', await ok(edit('tess', log, complete({ system: 'AGT Momusthandi HTF' }))), 'submit'));
    log = await ok(step('arch', log, 'publish'));
    assert.deepEqual(actionsOf(log), ['created', 'submitted', 'changes_requested', 'resubmitted', 'published']);
    assert.deepEqual(await archive(test), [log.id]);
    assert.match(await csv(test), /\r\nY,,20-Jun-2026,Low,Oimudumu,AGT Momusthandi HTF,,The academy opened its doors\.,IGravemind,,HTF Alba Research Academy,Hyades,Base,Tess Traveller,/);

    const mine = await get('tess', log.id);
    assert.deepEqual(mine.actions, ['revise'], 'its author changes a published log only with a proposal');
    await refused(edit('tess', mine, complete()), 403);
    await refused(remove('tess', mine), 403);
  });

  it('keeps a log’s place in the CSV through every later step', async () => {
    const { test, create, step, edit, ok } = await world();
    const first = await ok(step('tess', await create('tess', complete({ title: 'First' })), 'submit'));
    const second = await ok(step('ola', await create('ola', complete({ title: 'Second' })), 'submit'));
    await ok(step('arch', second, 'publish'));
    let log = await ok(step('tess', first, 'withdraw'));
    log = await ok(step('tess', await ok(edit('tess', log, complete({ title: 'First' }))), 'submit'));
    log = await ok(step('arch', log, 'publish'));
    const since = () => test.context.db.prepare('SELECT first_published_at FROM logs WHERE id = ?').pluck().get(log.id);
    const firstPublished = since();
    log = await ok(step('arch', await ok(step('arch', log, 'unpublish', 'Checking the dates.')), 'publish'));
    const text = await csv(test);
    assert.ok(text.indexOf(',First,') > 0 && text.indexOf(',First,') < text.indexOf(',Second,'));
    assert.ok(firstPublished);
    assert.equal(since(), firstPublished);
  });

  it('lets an author withdraw a log, and change a rejected one and submit it again', async () => {
    const { create, step, edit, ok } = await world();
    let log = await ok(step('tess', await create('tess'), 'submit'));
    log = await ok(step('tess', await ok(step('tess', log, 'withdraw')), 'submit'));
    log = await ok(step('arch', log, 'reject', 'Not an HTF event.'));
    log = await ok(step('tess', await ok(edit('tess', log, complete({ body: 'Now with the HTF’s part.' }))), 'submit'));
    assert.deepEqual(actionsOf(log), ['created', 'submitted', 'withdrawn', 'resubmitted', 'rejected', 'resubmitted']);
  });

  it('records a reviewer’s edit, and keeps the name they give the log', async () => {
    const { create, step, edit, ok } = await world();
    let log = await ok(step('tess', await create('tess'), 'submit'));
    log = await ok(edit('arch', log, complete({ reportingTraveller: 'Tess T.' })));
    assert.deepEqual([log.reportingTraveller, actionsOf(log).at(-1)], ['Tess T.', 'edited']);
    log = await ok(edit('tess', log, complete({ reportingTraveller: 'Changed back' })));
    assert.equal(log.reportingTraveller, 'Tess T.');
  });

  it('deletes a log with its history, its proposed change and its search entry', async () => {
    const { test, published, propose, remove, ok, create } = await world();
    const log = await ok(propose('tess', await published(), complete({ body: 'Another text.' })));
    assert.equal((await remove('arch', log)).statusCode, 204);
    for (const table of ['logs', 'log_events', 'log_revisions', 'log_names', 'logs_fts']) {
      assert.equal(test.context.db.prepare(`SELECT count(*) FROM ${table}`).pluck().get(), 0, table);
    }
    assert.equal((await remove('tess', await create('tess'))).statusCode, 204, 'its author, until it is published');
  });

  it('goes on after the author’s account is deleted, and for an imported log without one', async () => {
    const { test, ids, create, step, get, ok } = await world();
    const log = await ok(step('tess', await create('tess'), 'submit'));
    const admin = await setupAdmin(test);
    await test.app.inject({ method: 'DELETE', url: `/api/admin/members/${ids.tess}`, headers: { ...CSRF, cookie: admin } });
    const seen = await get('arch', log.id);
    assert.deepEqual([seen.authorName, seen.reportingTraveller], [null, 'Tess Traveller']);
    await ok(step('arch', seen, 'publish'));
    const imported = await get('arch', seedLog(test, { status: 'submitted', sortKey: 7, authorId: null }));
    await ok(step('arch', imported, 'publish'));
    assert.equal((await archive(test)).length, 2);
  });

  it('ends with the Archivist role, whose loss also signs the member out', async () => {
    const { test, ids, create, step, call, ok } = await world();
    const log = await ok(step('tess', await create('tess'), 'submit'));
    const admin = await setupAdmin(test);
    const changed = await test.app.inject({
      method: 'PUT', url: `/api/admin/members/${ids.arch}`, headers: { ...CSRF, cookie: admin }, payload: { displayName: 'IGravemind', role: 'Traveller', isActive: true },
    });
    assert.equal(changed.statusCode, 200, changed.body);
    assert.equal((await call('arch', 'GET', '/counts')).statusCode, 401);
    const cookie = await memberCookie(test, 'arch');
    const answer = await test.app.inject({ method: 'POST', url: `/api/member/logs/${log.id}/publish`, headers: { ...CSRF, cookie }, payload: { version: log.version } });
    assert.equal(answer.statusCode, 404);
  });

  it('needs a member’s session: neither a visitor nor the Admin gets in', async () => {
    const { test, create } = await world();
    const { id } = await create('tess');
    const admin = await setupAdmin(test);
    for (const cookie of ['', admin]) {
      for (const url of ['/api/member/logs', `/api/member/logs/${id}`]) assert.equal((await test.app.inject({ method: 'GET', url, headers: { cookie } })).statusCode, 401);
    }
  });

  it('is audited with the status and the names of changed fields, never a text or a note', async () => {
    const { test, create, edit, step, propose, decide, published, ok } = await world();
    let log = await ok(edit('tess', await create('tess'), complete({ body: 'A secret text.' })));
    log = await ok(step('tess', log, 'submit'));
    await ok(step('arch', log, 'request-changes', 'A secret note.'));
    const changed = await ok(propose('tess', await published(), complete({ body: 'A secret proposal.' })));
    await ok(decide('arch', changed, 'reject', 'A secret reason.'));
    const details = (action: string) => test.context.logs.listAudit({}, 100).items.find((entry) => entry.action === action)!.details;
    assert.deepEqual(details('replaceLog'), { status: 'draft', changed: ['body'] });
    assert.deepEqual(details('requestLogChanges'), { status: 'changes_requested', noted: true });
    assert.deepEqual(details('proposeLogChange'), { status: 'published', proposal: 'submitted', changed: ['body'] });
    assert.deepEqual(details('rejectLogProposal'), { status: 'published', proposal: 'reject', noted: true });
    for (const secret of ['A secret', 'HTF Alba Research Academy']) assert.equal(auditOf(test).includes(secret), false, secret);
  });
});

describe('proposed changes', () => {
  it('leave the published log as it is until an Archivist accepts them', async () => {
    const { test, published, propose, decide, get, list, counts, ok, refused } = await world();
    const log = await published();
    let mine = await ok(propose('tess', log, complete({ body: 'Every traveller is welcome.' })));
    assert.deepEqual([mine.version, mine.proposal?.status, mine.proposal?.authorName], [log.version, 'submitted', 'Tess Traveller']);
    assert.deepEqual(mine.actions, ['revise', 'withdrawRevision']);
    assert.doesNotMatch(await csv(test), /Every traveller/);

    assert.equal(await refused(propose('tess', mine, complete({ body: 'Again.' }), null), 409), 'conflict', 'an open change is replaced at its version');
    mine = await ok(propose('tess', mine, complete({ body: 'Every traveller in Hyades is welcome.' })));
    assert.equal(mine.proposal?.version, 2);
    for (const name of ['accept', 'request-changes', 'reject']) await refused(decide('tess', mine, name, name === 'accept' ? undefined : 'x'), 403);

    assert.deepEqual(await counts('arch'), { changesRequested: 0, review: 1 });
    assert.deepEqual((await list('arch', '?status=submitted')).items.map(({ id, proposalStatus }) => [id, proposalStatus]), [[log.id, 'submitted']]);
    const seen = await get('arch', log.id);
    assert.deepEqual(seen.actions, ['unpublish', 'delete', 'revise', 'acceptRevision', 'requestRevisionChanges', 'rejectRevision']);
    const accepted = await ok(decide('arch', seen, 'accept'));
    assert.deepEqual([accepted.proposal, accepted.status, accepted.version], [null, 'published', log.version + 1]);
    assert.deepEqual(actionsOf(accepted).slice(-2), ['revision_submitted', 'revision_accepted']);
    assert.match(await csv(test), /Every traveller in Hyades/);
    assert.deepEqual(await counts('arch'), { changesRequested: 0, review: 0 });
  });

  it('go back to their author with a note, and are submitted again', async () => {
    const { published, propose, decide, get, list, counts, ok, refused } = await world();
    const proposed = await ok(propose('tess', await published(), complete({ title: 'HTF Alba Research Academy Opens' })));
    await refused(decide('arch', proposed, 'request-changes', ''), 400, 'note', 'required');
    const back = await ok(decide('arch', proposed, 'request-changes', 'Keep the title.'));
    assert.equal(back.actions.includes('acceptRevision'), false);
    assert.deepEqual(await counts('tess'), { changesRequested: 1, review: null });
    assert.equal((await list('arch', '?status=submitted')).total, 0);
    assert.equal((await list('tess', '?status=changes_requested')).total, 1);
    const again = await ok(propose('tess', await get('tess', back.id), complete({ body: 'A clearer text.' })));
    assert.deepEqual([again.proposal?.status, actionsOf(again).at(-1)], ['submitted', 'revision_submitted']);
  });

  it('are rejected or withdrawn, and the log stays as it was', async () => {
    const { published, propose, decide, ok } = await world();
    const log = await published();
    const rejected = await ok(decide('arch', await ok(propose('tess', log, complete({ body: 'Rejected.' }))), 'reject'));
    assert.deepEqual([rejected.proposal, rejected.version, rejected.body], [null, log.version, log.body]);
    const withdrawn = await ok(decide('tess', await ok(propose('tess', rejected, complete({ body: 'Withdrawn.' }))), 'withdraw'));
    assert.equal(withdrawn.proposal, null);
    assert.deepEqual(actionsOf(withdrawn).slice(-4), ['revision_submitted', 'revision_rejected', 'revision_submitted', 'revision_withdrawn']);
  });

  it('are one at a time: an Archivist’s keeps the author from another', async () => {
    const { published, propose, decide, get, ok, refused } = await world();
    const log = await ok(propose('arch', await published(), complete({ body: 'A correction.', reportingTraveller: 'Tess T.' })));
    assert.equal(log.proposal?.content.reportingTraveller, 'Tess T.');
    await refused(propose('tess', log, complete({ body: 'Mine.' })), 403);
    await refused(decide('tess', log, 'withdraw'), 403);
    assert.deepEqual((await get('tess', log.id)).actions, []);
    assert.equal((await ok(decide('arch', log, 'accept'))).body, 'A correction.');
  });

  it('must change something, be complete, and come from the author or an Archivist', async () => {
    const { published, propose, ok, refused, step } = await world();
    const log = await published();
    await refused(propose('tess', log, complete()), 400, 'proposal', 'unchanged');
    await refused(propose('tess', log, complete({ body: '' })), 400, 'body', 'required');
    await refused(propose('ola', log, complete({ body: 'Hijack.' })), 404);
    const open = await ok(propose('tess', log, complete({ body: 'Pending.' })));
    const unpublished = await ok(step('arch', open, 'unpublish'));
    assert.deepEqual([unpublished.proposal, actionsOf(unpublished).at(-1)], [null, 'revision_rejected'], 'taking the log down closes them');
    assert.equal((await ok(step('arch', unpublished, 'publish'))).proposal, null);
  });
});

describe('Managers', () => {
  it('edit a published log in place, once its proposed change is decided', async () => {
    const { test, propose, decide, edit, get, ok, refused } = await world();
    const id = seedLog(test, { title: 'Imported embassy', sortKey: 7, authorId: null });
    let log = await get('mona', id);
    assert.deepEqual(log.actions, ['edit', 'unpublish', 'delete', 'revise']);
    log = await ok(edit('mona', log, complete({ title: 'Embassy, corrected' })));
    assert.deepEqual([log.status, log.events.at(-1)?.action, log.events.at(-1)?.actorName], ['published', 'edited', 'Mona Manager']);
    assert.match(await csv(test), /Embassy, corrected/);
    await refused(edit('mona', log, complete({ title: '' })), 400, 'title', 'required');
    await refused(edit('arch', log, complete()), 403);
    await refused(edit('tess', log, complete()), 404);

    await ok(propose('arch', log, complete({ title: 'Proposed title' })));
    log = await get('mona', id);
    assert.equal(log.actions.includes('edit'), false);
    assert.equal(await refused(edit('mona', log, complete({ title: 'Mine' })), 409), 'revision_open');
    log = await ok(decide('mona', log, 'reject'));
    assert.equal((await ok(edit('mona', log, complete({ title: 'Mine' })))).title, 'Mine');
  });
});

describe('the members’ list', () => {
  it('has the member’s own logs, and for reviewers every log but others’ drafts', async () => {
    const { create, step, ok, list, published } = await world();
    const titles = async (...query: Parameters<typeof list>) => (await list(...query)).items.map(({ title }) => title);
    await published(complete({ title: 'Published' }));
    await ok(step('ola', await create('ola', complete({ title: 'Submitted', system: 'Hidden' })), 'submit'));
    await create('tess', complete({ title: 'Draft' }));
    await create('mona', complete({ title: 'Mona’s draft' }));
    assert.deepEqual(await titles('tess'), ['Draft', 'Published']);
    assert.deepEqual(await titles('ola', '?status=any'), ['Submitted']);
    assert.deepEqual(await titles('arch'), ['Submitted', 'Published']);
    assert.deepEqual(await titles('mona'), ['Mona’s draft', 'Submitted', 'Published']);
    assert.deepEqual(await titles('mona', '?author=me'), ['Mona’s draft']);
    assert.deepEqual(await titles('mona', '?status=published'), ['Published']);
    assert.deepEqual(await titles('mona', '?q=submit'), ['Submitted']);
    assert.deepEqual(await titles('mona', '?system=hidden&status=submitted'), ['Submitted']);
  });

  it('comes in pages, with the logs to review in the order they were submitted', async () => {
    const { create, step, edit, ok, list, call } = await world();
    let first = await ok(step('tess', await create('tess', complete({ title: 'First' })), 'submit'));
    await ok(step('ola', await create('ola', complete({ title: 'Second' })), 'submit'));
    first = await ok(edit('tess', first, complete({ title: 'First, edited' })));
    for (const [query, expected] of [['?status=submitted', ['First, edited', 'Second']], ['?status=any', ['First, edited', 'Second']]] as const) {
      const page = await list('arch', `${query}&limit=1`);
      assert.deepEqual([page.total, page.items[0].title], [2, expected[0]], query);
      const next = await list('arch', `${query}&limit=1&cursor=${page.nextCursor}`);
      assert.deepEqual([next.items[0].title, next.nextCursor], [expected[1], null], query);
    }
    for (const query of ['?cursor=garbage', '?status=nonsense', '?author=ola', '?unknown=1']) assert.equal((await call('arch', 'GET', query)).statusCode, 400, query);
  });

  it('suggests only names from logs that the member sees, and visitors get neither status nor author', async () => {
    const { test, create, step, ok, call } = await world();
    await ok(step('ola', await create('ola', complete({ system: 'Hidden' })), 'submit'));
    const systems = async (who: 'tess' | 'ola' | 'arch') => (await call(who, 'GET', '/facets')).json().systems;
    assert.deepEqual([await systems('tess'), await systems('ola'), await systems('arch')], [[], ['Hidden'], ['Hidden']]);
    assert.equal((await test.app.inject({ method: 'GET', url: '/api/logs?status=submitted' })).statusCode, 400);
    assert.equal((await test.app.inject({ method: 'GET', url: '/api/logs?author=me' })).statusCode, 400);
  });
});

describe('notices', () => {
  it('name a log with the same title, or the same start date and system, and block nothing', async () => {
    const { published, call, propose } = await world();
    const noticesOf = async (answer: ReturnType<typeof call>) => {
      const { statusCode, body, json } = await answer;
      assert.ok(statusCode < 300, body);
      return (json().notices as { field: string; code: string; params?: object }[]).map(({ field, code, params }) => [field, code, params]);
    };
    const log = await published(complete({ system: 'AGT Momusthandi HTF' }));
    const save = (overrides: Partial<LogContent>) => noticesOf(call('ola', 'POST', '', complete(overrides)));
    const same = { title: 'HTF Alba Research Academy' };
    assert.deepEqual(await save({ title: ' htf alba research ACADEMY ', startDate: '2025-01-01' }), [['title', 'duplicate_title', same]]);
    assert.deepEqual(await save({ title: 'Academy opening day', system: ' agt momusthandi htf ' }), [
      ['title', 'word_count', { min: 4, max: 6, count: 3 }], ['startDate', 'duplicate_date_system', same],
    ]);
    assert.deepEqual(await save({ title: 'Another event of the day', startDate: '2026-06-21' }), []);
    assert.deepEqual(await noticesOf(propose('tess', log, complete({ system: 'AGT Momusthandi HTF', body: 'Changed.' }))), [], 'a log is not its own duplicate');
  });

  it('never give away a log that the writer may not see', async () => {
    const { create, step, call, remove, ok } = await world();
    const secret = complete({ title: 'Secret Expedition Plan Alpha' });
    const hidden = await create('ola', secret);
    const count = async (who: 'tess' | 'arch') => {
      const answer = (await call(who, 'POST', '', secret)).json() as { log: ManagedLogDetails; notices: unknown[] };
      await remove(who, answer.log);
      return answer.notices.length;
    };
    assert.deepEqual([await count('tess'), await count('arch')], [0, 0]);
    await ok(step('ola', hidden, 'submit'));
    assert.deepEqual([await count('tess'), await count('arch')], [0, 1]);
  });
});
