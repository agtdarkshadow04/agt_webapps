import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { ADMIN, CSRF, cookieFrom, multipart } from '@agt/core/testing/server';
import { openSafeZip, writeZip } from '@agt/core/server/zip';
import type { Article, ArticleListItem, ArticleVersion, VersionPage } from '../../src/lib/articles';
import { createTestServer, setupAdmin } from '../../server/test/helpers';
import type { TestServer } from '../../server/test/helpers';
import { convert } from '../convert';
import type { Conversion } from '../convert';
import { idsOf, readDump, timeOf } from '../dump';
import { moveText } from '../text';

// Made by AGT Knowledge Base 3.1.1 and 3.0.0 from made-up articles and members, all with this password. Each `.sql` is what
// `pg_restore` prints of the database, so the tests need no PostgreSQL. CI runs the real command.
const BACKUP = 'move/test/knowledge-base-3.1.1.zip';
const PASSWORD = 'Example-password-1!';
const printDump = () => readFileSync('move/test/knowledge-base-3.1.1.sql', 'utf8');
const SITE = 'https://kb.example.org';

const folder = mkdtempSync(path.join(tmpdir(), 'move-test-'));
after(() => rmSync(folder, { recursive: true, force: true }));

describe('a backup of 3.1 in this version', () => {
  let test: TestServer;
  let made: Conversion;
  let admin: string;
  const cookies: Record<string, string> = {};
  const get = async <Body>(url: string, cookie?: string): Promise<Body> => {
    const response = await test.app.inject({ method: 'GET', url, headers: cookie ? { cookie } : {} });
    assert.equal(response.statusCode, 200, `${url}: ${response.body}`);
    return response.json<Body>();
  };
  const status = async (url: string, cookie?: string) => (await test.app.inject({ method: 'GET', url, headers: cookie ? { cookie } : {} })).statusCode;
  const signIn = (url: string, username: string) => test.app.inject({ method: 'POST', url, headers: CSRF, payload: { username, password: PASSWORD } });
  const find = async (title: string) => {
    const { items } = await get<{ items: ArticleListItem[] }>('/api/articles', cookies.vega);
    return items.find((item) => item.title.startsWith(title))!;
  };

  before(async () => {
    made = await convert(BACKUP, folder, { printDump, site: SITE });
    test = await createTestServer();
    const temporary = await setupAdmin(test);
    const form = multipart({ action: 'restore' }, [{ name: 'backup', fileName: 'backup.zip', contentType: 'application/zip', data: readFileSync(made.file) }]);
    const restored = await test.app.inject({ method: 'POST', url: '/api/admin/restore', headers: { ...CSRF, cookie: temporary, ...form.headers }, payload: form.payload });
    assert.equal(restored.statusCode, 200, restored.body);
    assert.deepEqual(restored.json().ignoredSettings, []);
    assert.deepEqual(restored.json().droppedFiles, []);
    admin = cookieFrom(await signIn('/api/admin/login', 'admin'));
    for (const name of ['vega', 'rigel', 'rigel.two', 'long.name']) {
      const response = await signIn('/api/member/login', name);
      assert.equal(response.statusCode, 200, `${name}: ${response.body}`);
      cookies[name] = cookieFrom(response);
    }
  });
  after(() => test.close());

  it('counts what it brought along, and only its owner may read the file', () => {
    assert.deepEqual(made.counts, { articles: 5, versions: 11, tags: 2, members: 6, images: 4 });
    assert.deepEqual(readdirSync(folder), [path.basename(made.file)]);
    assert.equal(statSync(made.file).mode & 0o777, 0o600);
  });

  it('keeps the Admin, the members and their passwords', async () => {
    assert.notEqual((await test.app.inject({ method: 'POST', url: '/api/admin/login', headers: CSRF, payload: ADMIN })).statusCode, 200);
    const { items } = await get<{ items: Record<string, unknown>[] }>('/api/admin/members', admin);
    const members = Object.fromEntries(items.map(({ username, displayName, role, securityLevel, isActive, authSource }) => [username, [displayName, role, securityLevel, isActive, authSource]]));
    assert.deepEqual(members, {
      vega: ['Vega', 'Moderator', 5, true, 'local'],
      // AGT IAM names its members, so a local one with the same name gets another.
      Rigel: ['Rigel', 'Moderator', 4, true, 'agt_iam'],
      rigel: ['Rigel (2)', 'Editor', 2, true, 'local'],
      'rigel.two': ['rigel (3)', 'Editor', 1, true, 'local'],
      'long.name': ['The Extremely Long Traveller Name of the O', 'Editor', 1, true, 'local'],
      idle: ['Idle One', 'Editor', 0, false, 'local'],
    });
    const agt = items.find((item) => item.authSource === 'agt_iam')!;
    assert.deepEqual([agt.agtTravellerId, agt.iamPermission], ['traveller-77', 'SUBADMIN1']);
    assert.equal((await signIn('/api/member/login', 'idle')).statusCode, 401);
    assert.equal(made.notes.filter((note) => /display name/.test(note)).length, 3);
    assert.ok(made.notes.some((note) => /username only: vega\./.test(note)));
  });

  it('keeps every article with its level, its flags and its writers', async () => {
    const { items } = await get<{ items: ArticleListItem[] }>('/api/articles', cookies.vega);
    const articles = Object.fromEntries(items.map(({ title, securityLevel, pinned, protected: guarded, verified, createdBy, updatedBy }) => [title, [securityLevel, pinned, guarded, verified, createdBy, updatedBy]]));
    assert.deepEqual(articles, {
      'Portal Guide: 门户 🚀': [0, true, true, true, 'Vega', 'Vega'],
      'Internal field notes': [1, false, false, false, 'Founder', 'rigel (3)'],
      'Council minutes': [1, false, false, false, 'Vega', 'Vega'],
      'What the old hand knew': [3, false, false, false, 'Old Hand', 'Old Hand'],
      'Naming ships': [0, false, false, false, 'The Extremely Long Traveller Name of the O', 'The Extremely Long Traveller Name of the O'],
    });
    const visitors = await get<{ items: ArticleListItem[] }>('/api/articles');
    assert.deepEqual(visitors.items.map((item) => item.title).sort(), ['Naming ships', 'Portal Guide: 门户 🚀']);
    // The search words are there too.
    const found = await get<{ items: ArticleListItem[] }>('/api/articles?q=alliance', cookies.vega);
    assert.deepEqual(found.items.map((item) => item.title), ['What the old hand knew']);
  });

  it('keeps the text, with the addresses of its images and headings as they are here', async () => {
    const { id } = await find('Portal Guide');
    const { body, tags } = await get<Article>(`/api/articles/${id}`);
    assert.match(body, /^# Portal guide\n\nBackslash \\\\ and\ttab\.\n/);
    const image = /!\[A map\]\((\/uploads\/[0-9a-f-]+\.png)\)/.exec(body)![1];
    assert.ok(body.includes(`Also ${SITE}${image}\n`));
    assert.match(body, /!\[Deleted\]\(\/api\/images\/[0-9a-f-]+\)/);
    assert.ok(body.includes('[Back](#section-portal-guide), [again](#section-step-one-go-2 "The second one")'));
    assert.ok(body.includes(`[council](${SITE}/?article=`));
    assert.ok(body.includes('`[code](#portal-guide)`'));
    // A deleted tag is gone, and the others are in their order.
    assert.deepEqual(tags.map(({ name, color }) => [name, color]), [['Portal', '#b5c3b7'], ['Lore', '#101040']]);
    assert.equal(await status(image), 200);
  });

  it('keeps the history, and shows an image of an earlier version only to members', async () => {
    const { id } = await find('Portal Guide');
    const { items } = await get<VersionPage>(`/api/member/articles/${id}/versions`, cookies.vega);
    assert.deepEqual(items.map((item) => [item.version, item.current, item.pinned]), [[5, true, true], [4, false, true], [3, false, true], [2, false, false], [1, false, false]]);
    const { body } = await get<ArticleVersion>(`/api/member/articles/${id}/versions/1`, cookies.vega);
    assert.ok(body.includes('Backslash \\\\ and\ttab, C:\\new\\table, and a line:\n\n\\.\n\n'));
    assert.ok(body.endsWith('คู่มือ हिन्दी.'));
    const earlier = /\((\/uploads\/[0-9a-f-]+\.png)\)/.exec(body)![1];
    assert.deepEqual([await status(earlier), await status(earlier, cookies.rigel)], [404, 200]);
    // This one was for level 5 before.
    const minutes = await find('Council minutes');
    const seen = await get<VersionPage>(`/api/member/articles/${minutes.id}/versions`, cookies.rigel);
    assert.deepEqual(seen.items.map((item) => item.version), [2]);
  });

  it('keeps thumbnails, unused images and who uploaded them', async () => {
    const { thumbnail } = await find('Internal field notes');
    assert.match(thumbnail!, /\.gif$/);
    assert.deepEqual([await status(thumbnail!), await status(thumbnail!, cookies['rigel.two'])], [404, 200]);
    const { items } = await get<{ items: { uploader: unknown; width: number; unusedSince: string | null }[] }>('/api/admin/images', admin);
    assert.deepEqual(items.map((item) => [item.width, item.unusedSince === null]).sort(), [[1, true], [32, true], [64, true], [8, false]]);
  });

  it('keeps the answers to "Was this helpful?" and the settings', async () => {
    const { items } = await get<{ items: { title: string; yes: number; no: number }[] }>('/api/member/feedback', cookies.vega);
    assert.deepEqual(Object.fromEntries(items.map(({ title, yes, no }) => [title, [yes, no]])), { 'Portal Guide: 门户 🚀': [2, 1], 'Internal field notes': [0, 1], 'Council minutes': [1, 0] });
    const settings = await get<{ key: string; value: unknown; source: string }[]>('/api/admin/settings', admin);
    assert.deepEqual(Object.fromEntries(settings.filter((setting) => setting.source === 'dashboard').map(({ key, value }) => [key, value])),
      { 'site.title': 'Field Library', 'articles.defaultLevel': 1, 'session.rememberMe': true, 'session.rememberMeDays': 14 });
  });

  it('names the articles whose links need the address of the site', async () => {
    const { notes } = await convert(BACKUP, folder, { printDump });
    assert.ok(notes.some((note) => /without its address.*"Portal Guide/.test(note)));
    assert.ok(!made.notes.some((note) => /without its address/.test(note)));
  });

  it('refuses a damaged backup, one of an older version, and one that needs no conversion', async () => {
    const zip = await openSafeZip(BACKUP, { maxEntries: 100, maxUncompressedBytes: 10_000_000 });
    const files = await Promise.all(zip.entries.filter((entry) => !entry.isDirectory).map(async (entry) => ({ name: entry.name, data: await zip.read(entry) })));
    zip.close();
    const altered = async (name: string, data: Buffer) => {
      const file = path.join(folder, 'altered.zip');
      await writeZip(file, files.map((entry) => (entry.name === name ? { name, data } : entry)));
      return convert(file, folder, { printDump });
    };
    const manifest = JSON.parse(files.find((file) => file.name === 'manifest.json')!.data.toString()) as Record<string, unknown>;
    await assert.rejects(altered('database.dump', Buffer.from('x')), /database\.dump is missing from the backup or damaged/);
    await assert.rejects(altered('manifest.json', Buffer.from(JSON.stringify({ ...manifest, appVersion: '2.1.0', schemaVersion: 21 }))), /is from version 2\.1\.0\. Update/);
    await assert.rejects(convert(made.file, folder, { printDump }), /needs no conversion/);
  });
});

describe('a backup of 3.0.0', () => {
  it('restores like one of 3.1.1, only without the thumbnails and answers it never had', async () => {
    const made = await convert('move/test/knowledge-base-3.0.0.zip', folder, { printDump: () => readFileSync('move/test/knowledge-base-3.0.0.sql', 'utf8'), site: SITE });
    assert.deepEqual(made.counts, { articles: 5, versions: 11, tags: 2, members: 6, images: 4 });
    const test = await createTestServer();
    try {
      const temporary = await setupAdmin(test);
      const form = multipart({ action: 'restore' }, [{ name: 'backup', fileName: 'backup.zip', contentType: 'application/zip', data: readFileSync(made.file) }]);
      const restored = await test.app.inject({ method: 'POST', url: '/api/admin/restore', headers: { ...CSRF, cookie: temporary, ...form.headers }, payload: form.payload });
      assert.equal(restored.statusCode, 200, restored.body);
      assert.deepEqual([restored.json().ignoredSettings, restored.json().droppedFiles], [[], []]);
      const signIn = async (url: string, username: string) => cookieFrom(await test.app.inject({ method: 'POST', url, headers: CSRF, payload: { username, password: PASSWORD } }));
      const [admin, vega] = [await signIn('/api/admin/login', 'admin'), await signIn('/api/member/login', 'vega')];
      const get = async (url: string, cookie: string) => (await test.app.inject({ method: 'GET', url, headers: { cookie } })).json();

      const { items } = await get('/api/articles', vega) as { items: ArticleListItem[] };
      assert.deepEqual(Object.fromEntries(items.map(({ title, securityLevel, thumbnail, createdBy }) => [title, [securityLevel, thumbnail, createdBy]])), {
        'Portal Guide: 门户 🚀': [0, null, 'Vega'],
        'Internal field notes': [1, null, 'Rigel (2)'],
        'Council minutes': [1, null, 'Vega'],
        'What the old hand knew': [3, null, 'Old Hand'],
        'Naming ships': [0, null, 'The Extremely Long Traveller Name of the O'],
      });
      const guide = items.find((item) => item.title.startsWith('Portal Guide'))!;
      const versions = await get(`/api/member/articles/${guide.id}/versions`, vega) as VersionPage;
      assert.deepEqual(versions.items.map((item) => item.version), [5, 4, 3, 2, 1]);
      const { body } = await get(`/api/articles/${guide.id}`, vega) as Article;
      const image = /!\[A map\]\((\/uploads\/[0-9a-f-]+\.png)\)/.exec(body)![1];
      assert.equal((await test.app.inject({ method: 'GET', url: image })).statusCode, 200);

      // Two images are in a version of the guide. The others were waiting to be used.
      const { items: images } = await get('/api/admin/images', admin) as { items: { width: number; unusedSince: string | null }[] };
      assert.deepEqual(images.map((item) => [item.width, item.unusedSince === null]).sort(), [[1, false], [32, true], [64, true], [8, false]]);
      assert.deepEqual((await get('/api/member/feedback', vega) as { items: unknown[] }).items, []);
      const settings = await get('/api/admin/settings', admin) as { key: string; value: unknown }[];
      assert.equal(settings.find((setting) => setting.key === 'articles.defaultLevel')!.value, 1);
    } finally {
      await test.close();
    }
  });
});

describe('reading a dump', () => {
  it('reads every kind of value', () => {
    const tables = readDump('SET x;\nCOPY public.a (id, "value") FROM stdin;\n1\t\\N\n2\ta\\tb\\\\nc\\n\\r\n\\.\n\nCOPY public.b (id) FROM stdin;\n\\.\n');
    assert.deepEqual(tables.get('a'), [{ id: '1', value: null }, { id: '2', value: 'a\tb\\nc\n\r' }]);
    assert.deepEqual(tables.get('b'), []);
    assert.throws(() => readDump('COPY public.a (id) FROM stdin;\n1\n'), /ends in the middle/);
    assert.throws(() => readDump('COPY public.a (id) FROM stdin;\n1\t2\n\\.\n'), /wrong number/);
    assert.deepEqual([idsOf('{}'), idsOf('{a,b}'), idsOf(null)], [[], ['a', 'b'], []]);
  });

  it('reads times in any zone', () => {
    assert.equal(timeOf('2026-12-29 00:33:09.794583+00'), '2026-12-29T00:33:09.794Z');
    assert.equal(timeOf('2026-07-01 02:00:00+05:30'), '2026-06-30T20:30:00.000Z');
    assert.equal(timeOf('2026-07-01 02:00:00.5-04'), '2026-07-01T06:00:00.500Z');
    assert.throws(() => timeOf(null), /cannot be read/);
  });
});

describe('the addresses in a text', () => {
  const id = '4bb9691a-62b5-44ae-a6f7-44312e7702bf';
  const move = (body: string) => moveText(body, (image) => (image === id ? `/uploads/${id}.png` : null), SITE).body;

  it('changes those of images, wherever a link names one', () => {
    assert.equal(move(`[![a](/api/images/${id})](/api/images/${id} "Large")`), `[![a](/uploads/${id}.png)](/uploads/${id}.png "Large")`);
    assert.equal(move(`![a][1]\n\n[1]: /api/images/${id.toUpperCase()}`), `![a][1]\n\n[1]: /uploads/${id}.png`);
    assert.equal(move(`<${SITE}/api/images/${id}>`), `<${SITE}/uploads/${id}.png>`);
    assert.equal(move(`\`/api/images/${id}\``), `\`/api/images/${id}\``);
  });

  it('changes those of headings in any language, and leaves unknown ones', () => {
    assert.equal(move('[a](#a--b) [b](#a-b) [c](#%E9%97%A8%E6%88%B7)\n\n# A - B\n\n# 门户'), '[a](#a--b) [b](#section-a-b) [c](#section-门户)\n\n# A - B\n\n# 门户');
  });

  it('completes those of this site, and leaves other sites alone', () => {
    assert.equal(move('[a](/?article=1) [b](?article=2) [c](//other.example) [d](https://other.example/x) [e](mailto:a@example.org)'),
      `[a](${SITE}/?article=1) [b](${SITE}/?article=2) [c](//other.example) [d](https://other.example/x) [e](mailto:a@example.org)`);
  });
});
