/**
 * Uploaded images (spec §7.4, SEC-9, DATA-9): what an app tells the core about the content that uses them, detection by
 * magic bytes, storage as `uploads/<uuid>.<ext>`, who may read one, and the hourly clean-up. The routes are in
 * `imageRoutes.ts`.
 */
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { FastifyInstance, FastifyReply } from 'fastify';
import type { AdminMember, MemberRole } from '../lib/members';
import { FILE_EXTENSIONS, STORED_UPLOAD_NAME, UNUSED_UPLOAD_HOURS, UPLOAD_TYPES } from '../lib/uploads';
import type { UploadExtension, UploadMimeType } from '../lib/uploads';
import type { CoreContext } from './context';
import { HttpError } from './http';
import type { UploadedFile } from './http';
import { DRAFT } from './repository/drafts';
import * as repo from './repository/uploads';
import type { ImageTarget, UploadRecord } from './repository/uploads';
import type { Db } from './sqlite';

/** Who deletes an image, for a history the app keeps of its content. */
export interface ImageActor { actorType: 'admin' | 'member'; actorId: string | null; actorName: string }

/** The part of an app's images that a backup needs too. */
export interface ImageLinks {
  /**
   * Empties what refers to these uploads by ID, such as a cover, before their rows go, in the same transaction. A text
   * keeps its link and shows a missing image (SEC-12). Without an actor, a backup leaves out images whose file is lost.
   */
  unlink: (db: Db, uploadIds: readonly string[], actor: ImageActor | null) => void;
}

/** Content that uses an image, as the image lists show it. */
export interface UsingContent {
  title: string;
  /** The app's word for its state, or `deleted`. */
  status: string;
  /** The member who created it, who may delete an image that only their content uses (UPL-5); null without one. */
  creatorId: string | null;
  /** Its page while it is published, for the Admin. */
  url: string | null;
}

/**
 * What an app with images tells the core. The app also records the uses, with `recordImageUses()` in every write of its
 * content (UPL-2), and lets a writer add only uploads of their own (`uploadsOwnedBy()`, SEC-9).
 */
export interface ImagesDefinition<Context extends CoreContext = CoreContext> extends ImageLinks {
  /** The least role that uploads images. */
  uploadRole: MemberRole;
  /** The Admin writes content too, in the dashboard, and uploads images for it. */
  adminUploads?: boolean;
  /** The content of a use, or null if it is gone. */
  content: (context: Context, target: ImageTarget) => UsingContent | null;
  /**
   * Whether a member, or a visitor (`null`), may read the content, with their link to it if there is a page to open; null
   * if they may not. This decides who may see the image too (SEC-9): never answer more than the content's own page does.
   */
  readable: (context: Context, target: ImageTarget, viewer: AdminMember | null) => { url: string | null } | null;
}

export interface DetectedImage { mimeType: UploadMimeType; extension: UploadExtension; width: number; height: number }

/**
 * The type and dimensions of a PNG, JPEG, WebP or GIF from its bytes (SEC-9); null for anything else, SVG included,
 * and for an image whose header cannot be read.
 */
export function detectImage(data: Buffer): DetectedImage | null {
  const found = (extension: UploadExtension, width: number, height: number): DetectedImage | null =>
    width > 0 && height > 0 ? { mimeType: UPLOAD_TYPES[extension], extension, width, height } : null;
  if (data.length >= 24 && data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    && data.toString('latin1', 12, 16) === 'IHDR') {
    return found('png', data.readUInt32BE(16), data.readUInt32BE(20));
  }
  if (data.length >= 10 && (data.toString('latin1', 0, 6) === 'GIF87a' || data.toString('latin1', 0, 6) === 'GIF89a')) {
    return found('gif', data.readUInt16LE(6), data.readUInt16LE(8));
  }
  if (data.length >= 30 && data.toString('latin1', 0, 4) === 'RIFF' && data.toString('latin1', 8, 12) === 'WEBP') {
    const chunk = data.toString('latin1', 12, 16);
    if (chunk === 'VP8 ' && data[23] === 0x9d && data[24] === 0x01 && data[25] === 0x2a) {
      return found('webp', data.readUInt16LE(26) & 0x3fff, data.readUInt16LE(28) & 0x3fff);
    }
    if (chunk === 'VP8L' && data[20] === 0x2f) {
      const bits = data.readUInt32LE(21);
      return found('webp', (bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1);
    }
    if (chunk === 'VP8X') return found('webp', data.readUIntLE(24, 3) + 1, data.readUIntLE(27, 3) + 1);
    return null;
  }
  if (data.length >= 4 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) {
    let offset = 2;
    while (offset + 4 <= data.length) {
      if (data[offset] !== 0xff) return null;
      const marker = data[offset + 1];
      if (marker === 0xff) { offset += 1; continue; }
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { offset += 2; continue; }
      if (marker === 0xd9 || marker === 0xda) return null;
      const length = data.readUInt16BE(offset + 2);
      if (length < 2) return null;
      const startOfFrame = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
      if (startOfFrame) {
        if (offset + 9 > data.length) return null;
        return found('jpg', data.readUInt16BE(offset + 7), data.readUInt16BE(offset + 5));
      }
      offset += 2 + length;
    }
    return null;
  }
  return null;
}

export const imageRejected = () => new HttpError(415, 'image_rejected', 'Upload a PNG, JPEG, WebP or GIF image.');

/** The checks of SEC-9 on one uploaded file: its bytes decide the type, and its declared type and name must agree. */
export function checkImage(file: UploadedFile): DetectedImage {
  const detected = detectImage(file.data ?? Buffer.alloc(0));
  if (!detected) throw imageRejected();
  if (file.mimeType && file.mimeType !== 'application/octet-stream' && file.mimeType !== detected.mimeType) throw imageRejected();
  const extension = path.extname(file.fileName ?? '').slice(1).toLowerCase();
  if (extension && !FILE_EXTENSIONS[detected.extension].includes(extension)) throw imageRejected();
  return detected;
}

/** Where an upload's file is (DATA-9). */
export const uploadFile = (context: CoreContext, upload: Pick<UploadRecord, 'id' | 'extension'>) =>
  path.join(context.config.uploadsDir, `${upload.id}.${upload.extension}`);

/** Stores an image of a member, the Admin, or a visitor (`null`), inside the route's data write: the file first, then its row (BAK-8). */
export function storeUpload(context: CoreContext, uploader: AdminMember | 'admin' | null, file: UploadedFile): UploadRecord {
  const detected = checkImage(file);
  const member = uploader === 'admin' ? null : uploader;
  const data = file.data!;
  const id = randomUUID();
  const target = uploadFile(context, { id, extension: detected.extension });
  const temporary = path.join(context.config.uploadsDir, `.${id}.${detected.extension}.tmp`);
  mkdirSync(context.config.uploadsDir, { recursive: true });
  writeFileSync(temporary, data);
  renameSync(temporary, target);
  try {
    return repo.insertUpload(context.db, {
      ...detected, id, uploaderType: uploader === 'admin' ? 'admin' : member ? 'member' : 'anonymous', uploadedBy: member?.id ?? null,
      sizeBytes: data.length, sha256: createHash('sha256').update(data).digest('hex'),
    });
  } catch (error) {
    rmSync(target, { force: true });
    throw error;
  }
}

/**
 * Whether a viewer may read an upload on the image route (SEC-9), and whether a visitor could too:
 * - `public`: content that a visitor may read shows it, so anyone may;
 * - `private`: the viewer uploaded it, or may read content that uses it;
 * - null: anyone else, who gets `404`. The Admin reads uploads only through the Images tab's own route (UPL-4).
 */
export function uploadAccess<Context extends CoreContext>(
  images: ImagesDefinition<Context>, context: Context, upload: UploadRecord, member: AdminMember | null,
): 'public' | 'private' | null {
  // A draft opens an image to nobody: its writer uploaded it, or reads the content that shows it.
  const targets = repo.imageTargets(context.db, upload.id).filter(({ targetType }) => targetType !== DRAFT);
  if (targets.some((target) => images.readable(context, target, null))) return 'public';
  if (!member) return null;
  if (upload.uploaderType === 'member' && upload.uploadedBy === member.id) return 'private';
  return targets.some((target) => images.readable(context, target, member)) ? 'private' : null;
}

export const imageNotFound = () => new HttpError(404, 'not_found', 'This image does not exist.');

/** Sends a stored file as SEC-9 says: its detected type, inline, `nosniff`; `404` when the file is missing. */
export function sendUpload(context: CoreContext, reply: FastifyReply, upload: UploadRecord, cache: string) {
  let data: Buffer;
  try {
    data = readFileSync(uploadFile(context, upload));
  } catch {
    throw imageNotFound();
  }
  return reply
    .header('Content-Type', upload.mimeType)
    .header('Content-Disposition', `inline; filename="${upload.id}.${upload.extension}"`)
    .header('X-Content-Type-Options', 'nosniff')
    .header('Cache-Control', cache)
    .send(data);
}

/** Removes the files of deleted uploads, after the commit (BAK-8). */
function removeFiles(context: CoreContext, uploads: readonly Pick<UploadRecord, 'id' | 'extension'>[]): void {
  for (const upload of uploads) rmSync(uploadFile(context, upload), { force: true });
}

/** Deletes an upload whatever uses it (UPL-4, UPL-5), and then its file. Returns how many uses it had. */
export function deleteUpload(images: ImageLinks, context: CoreContext, upload: UploadRecord, actor: ImageActor): number {
  const uses = repo.imageTargets(context.db, upload.id).length;
  context.db.transaction(() => {
    images.unlink(context.db, [upload.id], actor);
    repo.deleteUploadRows(context.db, [upload.id]);
  })();
  removeFiles(context, [upload]);
  return uses;
}

/** Deletes the uploads unused since before `before`, or every unused one with null, and then their files. */
export function deleteUnused(context: CoreContext, before: string | null): { deleted: number; bytes: number } {
  const deleted = repo.deleteUnusedUploads(context.db, before);
  removeFiles(context, deleted);
  return { deleted: deleted.length, bytes: deleted.reduce((sum, upload) => sum + upload.sizeBytes, 0) };
}

// ------------------------------------------------------------------ expiry (UPL-3)

const HOUR_MS = 60 * 60 * 1000;
export const UNUSED_UPLOAD_MS = UNUSED_UPLOAD_HOURS * HOUR_MS;

/** The expiry changes the main database and `uploads/`, so it is a data write (BAK-8). */
export const UPLOAD_EXPIRY_JOB = { name: 'uploadExpiry', writesData: true } as const;

/**
 * Deletes every upload unused for more than 24 hours (UPL-3). Files no row names that are older than 24 hours go too: a
 * crash between a commit and a file delete leaves them, and a write in progress writes its file within moments of its
 * row.
 */
export function expireUploads(context: CoreContext, now = Date.now()): { deleted: number; bytes: number; strayFiles: number } {
  const result = deleteUnused(context, new Date(now - UNUSED_UPLOAD_MS).toISOString());
  let strayFiles = 0;
  const dir = context.config.uploadsDir;
  if (existsSync(dir)) {
    const known = new Set(repo.storedUploads(context.db).map((upload) => `${upload.id}.${upload.extension}`));
    for (const name of readdirSync(dir)) {
      if (known.has(name) || !(STORED_UPLOAD_NAME.test(name) || /^\..+\.tmp$/.test(name))) continue;
      const file = path.join(dir, name);
      if (statSync(file).mtimeMs >= now - UNUSED_UPLOAD_MS) continue;
      rmSync(file, { force: true });
      strayFiles += 1;
    }
  }
  return { ...result, strayFiles };
}

/** Runs the expiry when the app is ready and then every hour, inside the operation lock (UPL-3, BAK-8). */
export function scheduleUploadExpiry(app: FastifyInstance, context: CoreContext): void {
  let timer: NodeJS.Timeout | null = null;
  const run = () => void context.operation.runJob(UPLOAD_EXPIRY_JOB, () => {
    const result = expireUploads(context);
    if (result.deleted + result.strayFiles > 0) {
      app.log.info({ source: 'uploads', details: result }, `Deleted ${result.deleted} unused images (${result.bytes} bytes) and ${result.strayFiles} stray files.`);
    }
  }).catch((error: unknown) => app.log.error({ source: 'uploads', err: error }, 'The expiry of unused images failed.'));
  app.addHook('onReady', async () => {
    run();
    timer = setInterval(run, HOUR_MS);
    timer.unref();
  });
  app.addHook('onClose', async () => {
    if (timer) clearInterval(timer);
  });
}
