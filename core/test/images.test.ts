import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import type { FastifyInstance } from 'fastify';
import type { AdminMember } from '../lib/members';
import { MAX_IMAGE_BYTES } from '../lib/uploads';
import { buildApp } from '../server/app';
import type { AppDefinition } from '../server/app';
import { createBackup } from '../server/backup';
import { LOG_SETTINGS, SESSION_SETTINGS, siteSettings } from '../server/config';
import { asOperationOwner } from '../server/dataWrite';
import { checkImage, detectImage, expireUploads } from '../server/images';
import type { ImageActor } from '../server/images';
import { getUpload, imageTargets, recordImageUses, uploadsOwnedBy } from '../server/repository/uploads';
import { restoreBackup } from '../server/restore';
import { defineSettings } from '../server/settings';
import { EXAMPLE } from './fixtures/exampleApp';
import type { ExampleContext } from './fixtures/exampleApp';
import { closeNotes, openNotes } from './fixtures/notesApp';

const PASSWORD = 'member password 1234';
const HOUR = 3_600_000;
const CSRF = { 'x-agt-request': '1' };

function png(width = 2, height = 3): Buffer {
  const data = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(data);
  data.writeUInt32BE(13, 8);
  data.write('IHDR', 12, 'latin1');
  data.writeUInt32BE(width, 16);
  data.writeUInt32BE(height, 20);
  return data;
}

/** Smallest headers detection reads, padded: a GIF, a WebP (VP8X), a JPEG (APP0, then SOF0). */
const GIF = Buffer.concat([Buffer.from('GIF89a', 'latin1'), Buffer.from([2, 0, 3, 0]), Buffer.alloc(20)]);
const WEBP = (() => {
  const data = Buffer.alloc(40);
  data.write('RIFF', 0, 'latin1');
  data.writeUInt32LE(32, 4);
  data.write('WEBPVP8X', 8, 'latin1');
  data.writeUIntLE(4 - 1, 24, 3);
  data.writeUIntLE(5 - 1, 27, 3);
  return data;
})();
const JPEG = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]), Buffer.from('JFIF\0', 'latin1'), Buffer.alloc(9),
  Buffer.from([0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x07, 0x00, 0x06]), Buffer.alloc(20),
]);
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>');

describe('detectImage (SEC-9)', () => {
  it('reads PNG, GIF, WebP and JPEG by their bytes, and nothing else', () => {
    assert.deepEqual(detectImage(png()), { mimeType: 'image/png', extension: 'png', width: 2, height: 3 });
    assert.deepEqual(detectImage(GIF), { mimeType: 'image/gif', extension: 'gif', width: 2, height: 3 });
    assert.deepEqual(detectImage(WEBP), { mimeType: 'image/webp', extension: 'webp', width: 4, height: 5 });
    assert.deepEqual(detectImage(JPEG), { mimeType: 'image/jpeg', extension: 'jpg', width: 6, height: 7 });
    for (const data of [SVG, Buffer.from('%PDF-1.7'), Buffer.from('<html></html>'), Buffer.alloc(0), png().subarray(0, 20)]) {
      assert.equal(detectImage(data), null);
    }
  });
});

/** Notes of the test, by ID. Visitors read those at level 0, members those within their level or of their own. */
interface Note { title: string; status: string; creatorId: string | null; level: number }
const notes = new Map<string, Note>();
const unlinked: { ids: readonly string[]; actor: ImageActor | null }[] = [];

const GALLERY: AppDefinition<ExampleContext> = {
  ...EXAMPLE,
  members: { roles: ['Reader', 'Writer', 'Reviewer'], securityLevels: true },
  onSettingsChange: undefined,
  images: {
    uploadRole: 'Writer',
    content: (_context, { targetId }) => {
      const note = notes.get(targetId);
      return note ? { ...note, url: `?note=${targetId}` } : null;
    },
    readable: (_context, { targetId }, viewer: AdminMember | null) => {
      const note = notes.get(targetId);
      if (!note) return null;
      if (note.level <= (viewer?.securityLevel ?? 0)) return { url: `?note=${targetId}` };
      return viewer && note.creatorId === viewer.id ? { url: null } : null;
    },
    unlink: (db, ids, actor) => {
      unlinked.push({ ids, actor });
      for (const id of ids) db.prepare('UPDATE notes SET upload_id = NULL WHERE upload_id = ?').run(id);
    },
  },
};

const dir = mkdtempSync(path.join(tmpdir(), 'agt-images-'));
const open: { app: FastifyInstance; context: ExampleContext }[] = [];
after(async () => {
  for (const { app, context } of open) { await app.close(); closeNotes(context); }
  rmSync(dir, { recursive: true, force: true });
});

/** The app with a member of each role: Ana and Ben write, Rea only reads, all at level 1 but Ben. */
async function gallery(definition = GALLERY) {
  const context: ExampleContext = { ...openNotes(path.join(dir, String(open.length))), setupPassword: 'temporary-setup-password', apiKey: null };
  const app = await buildApp(definition, context);
  open.push({ app, context });
  const send = (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, cookie = '', payload?: object | Buffer, headers = {}) =>
    app.inject({ method, url, headers: { ...CSRF, cookie, ...headers }, ...(payload ? { payload } : {}) });
  const cookieOf = (response: Awaited<ReturnType<typeof send>>) => String(response.headers['set-cookie']).split(';')[0];
  const admin = cookieOf(await send('POST', '/api/setup', '', {
    setupPassword: 'temporary-setup-password', username: 'admin', password: 'correct horse battery staple',
  }));
  const member = async (username: string, role: string, securityLevel: number) => {
    const created = await send('POST', '/api/admin/members', admin, { username, displayName: username, role, securityLevel, password: PASSWORD });
    assert.equal(created.statusCode, 201, created.body);
    return { id: created.json().member.id as string, cookie: cookieOf(await send('POST', '/api/member/login', '', { username, password: PASSWORD, rememberMe: false })) };
  };
  const [ana, ben, rea] = [await member('ana', 'Writer', 1), await member('ben', 'Reviewer', 0), await member('rea', 'Reader', 1)];
  const post = (cookie: string, data: Buffer, fileName = 'map.png', type = 'image/png', url = '/api/member/uploads') => send('POST', url, cookie, Buffer.concat([
    Buffer.from(`--x\r\nContent-Disposition: form-data; name="file"; filename="${fileName}"\r\nContent-Type: ${type}\r\n\r\n`), data, Buffer.from('\r\n--x--\r\n'),
  ]), { 'content-type': 'multipart/form-data; boundary=x' });
  const upload = async (cookie: string) => {
    const response = await post(cookie, png());
    assert.equal(response.statusCode, 201, response.body);
    return response.json() as { id: string; url: string };
  };
  const use = (noteId: string, ...ids: string[]) => asOperationOwner(() => recordImageUses(context.db, { targetType: 'note', targetId: noteId }, ids));
  const see = async (url: string, cookie = '') => {
    const response = await send('GET', url, cookie);
    return response.statusCode === 200 ? String(response.headers['cache-control']).split(',')[0] : response.statusCode;
  };
  return { app, context, send, admin, ana, ben, rea, post, upload, use, see };
}

let count = 0;
function note(fields: Partial<Note>): string {
  count += 1;
  const id = `00000000-0000-4000-8000-${String(count).padStart(12, '0')}`;
  notes.set(id, { title: `Note ${count}`, status: 'open', creatorId: null, level: 0, ...fields });
  return id;
}

describe('uploading (SEC-9, UPL-1)', () => {
  it('is the Admin\'s too in an app where the Admin writes content', async () => {
    const forAdmin = [undefined, undefined, '/api/admin/uploads'] as const;
    const without = await gallery();
    assert.equal((await without.post(without.admin, png(), ...forAdmin)).statusCode, 404);
    const { context, admin, ana, post, see } = await gallery({ ...GALLERY, images: { ...GALLERY.images!, adminUploads: true } });
    assert.equal((await post(ana.cookie, png(), ...forAdmin)).statusCode, 401);
    assert.equal((await post(admin, SVG, ...forAdmin)).json().error, 'image_rejected');
    const response = await post(admin, png(), ...forAdmin);
    assert.equal(response.statusCode, 201, response.body);
    const { id, url } = response.json();
    assert.equal(getUpload(context.db, id)!.uploaderType, 'admin');
    assert.deepEqual([await see(url), await see(url, ana.cookie), await see(url, admin)], [404, 404, 404], 'only the Admin\'s route shows it until it is used');
    assert.equal(await see(`/api/admin/images/${id}/file`, admin), 'private');
  });

  it('needs the role the app names, and a real image of at most the set size', async () => {
    const { context, ana, ben, rea, post } = await gallery();
    assert.equal((await post('', png())).statusCode, 401);
    assert.equal((await post(rea.cookie, png())).json().error, 'forbidden');
    assert.equal((await post(ben.cookie, png())).statusCode, 201, 'a higher role may too');
    assert.equal((await post(ana.cookie, SVG, 'map.svg', 'image/svg+xml')).json().error, 'image_rejected');
    assert.equal((await post(ana.cookie, SVG)).statusCode, 415, 'a false type and name do not help');
    assert.equal((await post(ana.cookie, png(), 'map.gif')).statusCode, 415);
    asOperationOwner(() => context.db.prepare("INSERT INTO settings VALUES ('uploads.maxImageBytes', '1024', 'then', 'then')").run());
    assert.equal((await post(ana.cookie, Buffer.concat([png(), Buffer.alloc(1024)]))).statusCode, 413);
    assert.equal(readdirSync(context.config.uploadsDir).length, 1, 'only the accepted file is stored');
    assert.throws(() => checkImage({ data: Buffer.alloc(0), fileName: 'a.png', mimeType: 'image/png' } as Parameters<typeof checkImage>[0]));
    assert.ok(MAX_IMAGE_BYTES >= 1024);
  });
});

describe('reading an image (SEC-9)', () => {
  it('follows the content that uses it, whichever use opens it', async () => {
    const { ana, ben, rea, admin, upload, use, see } = await gallery();
    const { id, url } = await upload(ana.cookie);
    const readers = async () => [await see(url), await see(url, rea.cookie), await see(url, ben.cookie), await see(url, ana.cookie)];
    assert.deepEqual(await readers(), [404, 404, 404, 'private'], 'unused: its uploader');
    const secret = note({ level: 5, creatorId: ben.id });
    use(secret, id);
    assert.deepEqual(await readers(), [404, 404, 'private', 'private']);
    const internal = note({ level: 1 });
    use(internal, id);
    assert.deepEqual(await readers(), [404, 'private', 'private', 'private']);
    use(note({ level: 0 }), id);
    assert.deepEqual(await readers(), ['public', 'public', 'public', 'public']);
    notes.clear();
    assert.deepEqual(await readers(), [404, 404, 404, 'private'], 'content that is gone opens nothing');
    assert.equal(await see(url, admin), 404, 'the Admin reads it in the Images tab only');
    assert.equal(await see(url.replace('.png', '.gif'), ana.cookie), 404);
  });
});

describe('uses (UPL-2) and expiry (UPL-3)', () => {
  it('marks an upload used and unused, and keeps the time of one that stays unused', async () => {
    const { context, ana, ben, upload, use } = await gallery();
    const [first, second] = [await upload(ana.cookie), await upload(ana.cookie)];
    const since = () => [first, second].map(({ id }) => getUpload(context.db, id)!.unusedSince);
    const [firstSince, secondSince] = since();
    assert.ok(firstSince && secondSince);
    const [one, two] = [note({}), note({})];
    use(one, first.id, 'unknown');
    use(two, first.id);
    assert.deepEqual(since(), [null, secondSince]);
    assert.deepEqual(imageTargets(context.db, first.id).map(({ targetId }) => targetId), [one, two]);
    use(one);
    assert.equal(since()[0], null, 'the other note still uses it');
    use(two, second.id);
    assert.ok(since()[0]);
    assert.equal(since()[1], null);
    assert.deepEqual([...uploadsOwnedBy(context.db, [first.id, 'unknown'], ana.id)], [first.id]);
    assert.equal(uploadsOwnedBy(context.db, [first.id], ben.id).size, 0);
    assert.throws(() => recordImageUses(context.db, { targetType: 'note', targetId: one }, []), /recordImageUses/, 'only in a data write');
  });

  it('deletes what was unused for a day, and files of that age that no row names', async () => {
    const { context, ana, upload, use } = await gallery();
    const [used, unused] = [await upload(ana.cookie), await upload(ana.cookie)];
    use(note({}), used.id);
    const stray = path.join(context.config.uploadsDir, `${note({})}.png`);
    writeFileSync(stray, png());
    const expire = (hours: number) => asOperationOwner(() => expireUploads(context, Date.now() + hours * HOUR));
    assert.deepEqual(expire(23), { deleted: 0, bytes: 0, strayFiles: 0 });
    utimesSync(stray, 1, 1);
    assert.deepEqual(expire(0), { deleted: 0, bytes: 0, strayFiles: 1 });
    assert.deepEqual(expire(25), { deleted: 1, bytes: png().length, strayFiles: 0 });
    assert.equal(getUpload(context.db, unused.id), null);
    assert.deepEqual(readdirSync(context.config.uploadsDir), [path.basename(used.url)]);
  });
});

describe('the lists (UPL-4, UPL-5)', () => {
  it('show the Admin every use and a member only the readable ones, in order', async () => {
    const { ana, ben, admin, upload, use, send } = await gallery();
    const { id } = await upload(ana.cookie);
    await upload(ben.cookie);
    const [hidden, open] = [note({ title: 'B', level: 5 }), note({ title: 'A', status: 'deleted' })];
    use(hidden, id);
    use(open, id);
    const all = (await send('GET', '/api/admin/images', admin)).json();
    assert.equal(all.items.length, 2);
    const listed = all.items.find((item: { id: string }) => item.id === id);
    assert.deepEqual(listed.uses.map((entry: object) => entry), [
      { targetType: 'note', targetId: open, title: 'A', status: 'deleted', url: `?note=${open}` },
      { targetType: 'note', targetId: hidden, title: 'B', status: 'open', url: `?note=${hidden}` },
    ]);
    assert.deepEqual(listed.uploader, { type: 'member', id: ana.id, username: 'ana' });
    const own = (await send('GET', '/api/member/images', ana.cookie)).json();
    assert.deepEqual(own.items.map((item: { id: string; inUse: boolean; uses: { title: string }[] }) => [item.id, item.inUse, item.uses.map(({ title }) => title)]), [[id, true, ['A']]]);
    const first = (await send('GET', '/api/admin/images?limit=1', admin)).json();
    const rest = (await send('GET', `/api/admin/images?limit=1&cursor=${first.nextCursor}`, admin)).json();
    assert.deepEqual([...first.items, ...rest.items].map((item) => item.id), all.items.map((item: { id: string }) => item.id));
    assert.equal(rest.nextCursor, null);
    assert.equal((await send('GET', '/api/admin/images?cursor=nonsense', admin)).statusCode, 400);
  });

  it('let a member delete only what no one else\'s content uses, and the Admin anything', async () => {
    const { context, ana, ben, admin, upload, use, send } = await gallery();
    const { id } = await upload(ana.cookie);
    const [own, foreign] = [note({ creatorId: ana.id }), note({ creatorId: ben.id })];
    use(own, id);
    use(foreign, id);
    const remove = async (cookie: string, target = id) => (await send('DELETE', `/api/member/images/${target}`, cookie)).statusCode;
    assert.equal(await remove(ben.cookie), 404, 'not theirs');
    assert.equal(await remove(ana.cookie), 409);
    use(foreign);
    context.db.prepare('INSERT INTO notes (text, upload_id) VALUES (?, ?)').run('covered', id);
    assert.equal(await remove(ana.cookie), 204, 'the app unlinked it first');
    assert.deepEqual(unlinked.at(-1), { ids: [id], actor: { actorType: 'member', actorId: ana.id, actorName: 'ana' } });
    assert.deepEqual(readdirSync(context.config.uploadsDir), []);

    const other = await upload(ana.cookie);
    use(foreign, other.id);
    const spare = await upload(ana.cookie);
    assert.deepEqual((await send('GET', '/api/admin/images/summary', admin)).json(), { count: 2, totalBytes: 66, unusedCount: 1, unusedBytes: 33 });
    assert.deepEqual((await send('POST', '/api/admin/images/cleanup', admin)).json(), { deleted: 1, bytes: 33 });
    assert.equal(getUpload(context.db, spare.id), null);
    assert.equal((await send('GET', `/api/admin/images/${other.id}/file`, admin)).statusCode, 200);
    assert.equal((await send('DELETE', `/api/admin/images/${other.id}`, admin)).statusCode, 204);
    assert.equal(unlinked.at(-1)!.actor!.actorType, 'admin');
    assert.equal((await send('DELETE', `/api/admin/images/${other.id}`, admin)).statusCode, 404);
  });
});

describe('backups (UPL-7)', () => {
  it('leave out an image whose file is lost, with its uses, and restore the others', async () => {
    const { context, ana, upload, use } = await gallery();
    const [kept, lost] = [await upload(ana.cookie), await upload(ana.cookie)];
    use(note({}), kept.id, lost.id);
    context.db.prepare('INSERT INTO notes (text, upload_id) VALUES (?, ?)').run('covered', lost.id);
    rmSync(path.join(context.config.uploadsDir, path.basename(lost.url)));
    const { path: zip } = await createBackup(GALLERY, context, { keep: true, prefix: 'images' });
    assert.deepEqual(unlinked.at(-1), { ids: [lost.id], actor: null });
    assert.ok(getUpload(context.db, lost.id), 'the live data is not changed');
    await restoreBackup(GALLERY, context, zip);
    assert.equal(getUpload(context.db, lost.id), null);
    assert.equal(imageTargets(context.db, lost.id).length, 0);
    assert.equal(imageTargets(context.db, kept.id).length, 1);
    assert.deepEqual(readdirSync(context.config.uploadsDir), [path.basename(kept.url)]);
  });
});

describe('an app', () => {
  it('needs members and IMAGE_SETTINGS to have images', async () => {
    const context: ExampleContext = { ...openNotes(path.join(dir, 'without')), apiKey: null };
    try {
      await assert.rejects(buildApp({ ...GALLERY, members: undefined }, context), /images needs members, and IMAGE_SETTINGS/);
      const settings = defineSettings({ ...siteSettings('Example'), ...SESSION_SETTINGS, ...LOG_SETTINGS });
      await assert.rejects(buildApp({ ...GALLERY, settings }, context), /IMAGE_SETTINGS/);
    } finally {
      closeNotes(context);
    }
  });

  it('without images has no image routes', async () => {
    const { send, admin, ana } = await gallery({ ...GALLERY, images: undefined });
    assert.equal((await send('GET', '/api/admin/images', admin)).statusCode, 404);
    assert.equal((await send('GET', '/api/member/images', ana.cookie)).statusCode, 404);
  });
});
