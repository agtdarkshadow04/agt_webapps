import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { describe, it } from 'node:test';
import { asOperationOwner } from '@agt/core/server/dataWrite';
import { recordImageUses } from '@agt/core/server/repository/uploads';
import { closedAfterTests } from '@agt/core/testing/server';
import type { LogStatus } from '../../src/lib/logRules';
import { REVISION, removeImages } from '../repository';
import { CSRF, PNG, createMember, createTestServer, memberCookie, multipart, sampleLog, seedLog, setupAdmin } from './helpers';
import type { TestServer } from './helpers';

const get = ({ app }: TestServer, url: string, cookie?: string) => app.inject({ method: 'GET', url, headers: cookie ? { cookie } : {} });

async function upload({ app }: TestServer, cookie: string): Promise<string> {
  const body = multipart({}, [{ name: 'file', fileName: 'map.png', contentType: 'image/png', data: PNG }]);
  const answer = await app.inject({ method: 'POST', url: '/api/member/uploads', headers: { ...CSRF, cookie, ...body.headers }, payload: body.payload });
  assert.equal(answer.statusCode, 201, answer.body);
  return answer.json().url;
}

const uploadId = (url: string) => url.slice('/uploads/'.length, -'.png'.length);

describe('images of logs', () => {
  const start = closedAfterTests(createTestServer);

  /** An uploader, another Traveller and an Archivist, all signed in. */
  async function server() {
    const test = await start();
    const { id } = await createMember(test);
    await createMember(test, { username: 'other', displayName: 'Other' });
    await createMember(test, { username: 'archivist', displayName: 'Archivist', role: 'Archivist' });
    const [author, other, archivist] = await Promise.all(['traveller1', 'other', 'archivist'].map((name) => memberCookie(test, name)));
    return { test, authorId: id, author, other, archivist };
  }

  it('are seen by everyone once a published log shows them, and before that only by who may see the log', async () => {
    const seenBy = async (status: LogStatus) => {
      const { test, authorId, author, other, archivist } = await server();
      const url = await upload(test, author);
      seedLog(test, { status, authorId, publishedAt: null, images: [{ url, caption: '', credit: '' }] });
      const statuses = await Promise.all([undefined, other, archivist, author].map(async (cookie) => (await get(test, url, cookie)).statusCode));
      return statuses.join(' ');
    };
    // A visitor, another Traveller, an Archivist, and the author.
    assert.equal(await seenBy('published'), '200 200 200 200');
    assert.equal(await seenBy('draft'), '404 404 404 200', 'nobody else sees a draft');
    for (const status of ['submitted', 'changes_requested', 'rejected', 'unpublished'] as const) assert.equal(await seenBy(status), '404 404 200 200', status);
  });

  it('of a proposed change are seen by its author and the Archivists only', async () => {
    const { test, authorId, author, other, archivist } = await server();
    const url = await upload(test, author);
    const log = seedLog(test, { authorId, images: [] });
    const revision = randomUUID();
    const { db } = test.context;
    db.prepare(`INSERT INTO log_revisions (id, log_id, author_type, author_id, author_name, content, base_version, status, submitted_at, created_at, updated_at)
      VALUES (?, ?, 'member', ?, 'Traveller One', ?, 1, 'submitted', '', '', '')`)
      .run(revision, log, authorId, JSON.stringify({ ...sampleLog(), images: [{ url, caption: '', credit: '' }] }));
    asOperationOwner(() => recordImageUses(db, { targetType: REVISION, targetId: revision }, [uploadId(url)]));
    const statuses = await Promise.all([undefined, other, archivist, author].map(async (cookie) => (await get(test, url, cookie)).statusCode));
    assert.deepEqual(statuses, [404, 404, 200, 200]);

    asOperationOwner(() => removeImages(db, [uploadId(url)], null));
    const { content } = db.prepare('SELECT content FROM log_revisions').get() as { content: string };
    assert.deepEqual(JSON.parse(content).images, [], 'a deleted image leaves the proposed change too');
  });

  it('leave their log, with their caption, when they are deleted', async () => {
    const { test, authorId, author } = await server();
    const url = await upload(test, author);
    const kept = { url: 'https://example.com/a.png', caption: 'Kept', credit: '' };
    const log = seedLog(test, { authorId, images: [{ url, caption: 'Gone', credit: '' }, kept] });
    const answer = await test.app.inject({ method: 'DELETE', url: `/api/member/images/${uploadId(url)}`, headers: { ...CSRF, cookie: author } });
    assert.equal(answer.statusCode, 204, answer.body);
    assert.deepEqual((await get(test, `/api/logs/${log}`)).json().images, [kept]);
    assert.deepEqual(test.context.db.prepare('SELECT action, actor_name FROM log_events').all(), [{ action: 'edited', actor_name: 'Traveller One' }]);
    assert.deepEqual(test.context.db.prepare('SELECT version FROM logs').get(), { version: 2 });
  });

  it('come back with a backup, and so does their log', async () => {
    const { test, authorId, author } = await server();
    const url = await upload(test, author);
    const id = seedLog(test, { authorId, images: [{ url, caption: 'A map', credit: '' }] });
    const log = (await get(test, `/api/logs/${id}`)).json();
    const cookie = await setupAdmin(test);
    const backup = await get(test, '/api/admin/backup', cookie);
    assert.equal(backup.statusCode, 200, backup.body.slice(0, 200));
    test.context.db.prepare('DELETE FROM logs').run();

    const body = multipart({ action: 'restore' }, [{ name: 'backup', fileName: 'backup.zip', contentType: 'application/zip', data: backup.rawPayload }]);
    const restored = await test.app.inject({ method: 'POST', url: '/api/admin/restore', headers: { ...CSRF, cookie, ...body.headers }, payload: body.payload });
    assert.equal(restored.statusCode, 200, restored.body);
    assert.deepEqual((await get(test, `/api/logs/${id}`)).json(), log);
    assert.equal((await get(test, url)).statusCode, 200);
  });
});
