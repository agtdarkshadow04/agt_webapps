/**
 * The images' routes, the same in every app with images: uploading one, reading one at `/uploads/{name}` (SEC-9), the
 * Admin's Images tab (UPL-4) and the members' My images (UPL-5).
 */
import { Type } from '@sinclair/typebox';
import type { FastifyRequest } from 'fastify';
import { roleOrder } from '../lib/members';
import type { AdminMember, MemberRole } from '../lib/members';
import { STORED_UPLOAD_NAME, uploadPath } from '../lib/uploads';
import { isUuidV4 } from '../lib/validation';
import { setAudit } from './audit';
import type { CoreContext } from './context';
import { decodeCursor, encodeCursor } from './cursor';
import type { DraftsDefinition } from './drafts';
import { HttpError, readMultipart } from './http';
import { deleteUnused, deleteUpload, imageNotFound, imageRejected, sendUpload, storeUpload, uploadAccess } from './images';
import type { ImageActor, ImagesDefinition, UsingContent } from './images';
import { getAdmin } from './repository/admin';
import { DRAFT, draftUse } from './repository/drafts';
import * as repo from './repository/uploads';
import type { ImageTarget, UploadListItem, UploadRecord } from './repository/uploads';
import { route } from './route';
import type { RouteDefinition } from './route';
import { NoContent, Nullable, Timestamp, Uuid } from './schemas';
import type { AppSettings } from './settings';

/** The parts of an app's definition that its images need. */
export interface ImagesApp<Context extends CoreContext = CoreContext> {
  images: ImagesDefinition<Context>;
  drafts?: DraftsDefinition<Context>;
  /** The app's roles, least powerful first. */
  roles: readonly MemberRole[];
  /** With `IMAGE_SETTINGS` among them. */
  settings: AppSettings;
}

const closed = { additionalProperties: false } as const;
const ImageIdParams = Type.Object({ id: Type.String({ maxLength: 64 }) }, closed);

const UploadFormSchema = Type.Object({
  file: Type.String({ format: 'binary', description: 'A PNG, JPEG, WebP or GIF image, at most `uploads.maxImageBytes` (SEC-9).' }),
});

const FileFields = {
  id: Uuid,
  url: Type.String({ description: 'The image\'s path on this app, `/uploads/<id>.<ext>`, as a text holds it.' }),
  mimeType: Type.String({ description: 'The type detected from the file\'s bytes.' }),
  sizeBytes: Type.Integer(),
  width: Type.Integer(),
  height: Type.Integer(),
};

const UploadSchema = Type.Object(FileFields,
  { description: 'An uploaded image, unused until some content uses it; unused images are deleted after 24 hours (UPL-3).' });

const ImageUseSchema = Type.Object({
  targetType: Type.String({ description: 'The kind of content.' }),
  targetId: Uuid,
  title: Type.String({ description: 'The content\'s title; empty for a member\'s draft in the Admin\'s list.' }),
  status: Type.String({ description: 'The content\'s status, or `deleted`.' }),
  url: Nullable(Type.String({ description: 'The content\'s page in the public UI, if the caller has one to open.' })),
});

const ListedFields = { ...FileFields, createdAt: Timestamp, unusedSince: Nullable(Timestamp) };

const AdminImagePageSchema = Type.Object({
  items: Type.Array(Type.Object({
    ...ListedFields,
    sha256: Type.String(),
    uploader: Type.Object({
      type: Type.Union([Type.Literal('admin'), Type.Literal('member'), Type.Literal('anonymous'), Type.Literal('deleted_member')]),
      id: Type.Optional(Uuid),
      username: Type.Optional(Type.String()),
    }),
    useCount: Type.Integer(),
    uses: Type.Array(ImageUseSchema, { description: 'At most 20 uses.' }),
  }, { description: 'An upload as the Admin sees it (UPL-4).' })),
  nextCursor: Nullable(Type.String()),
});

const MemberImagePageSchema = Type.Object({
  items: Type.Array(Type.Object({
    ...ListedFields,
    inUse: Type.Boolean(),
    uses: Type.Array(ImageUseSchema, { description: 'Only the uses the member may read, so `inUse` can be true while it is empty.' }),
  }, { description: 'One of the member\'s own uploads (UPL-5).' })),
  nextCursor: Nullable(Type.String()),
});

const ImageSummarySchema = Type.Object({
  count: Type.Integer(), totalBytes: Type.Integer(), unusedCount: Type.Integer(), unusedBytes: Type.Integer(),
});

const paging = {
  cursor: Type.Optional(Type.String({ maxLength: 512 })),
  limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 100, description: 'Defaults to 25.' })),
  unused: Type.Optional(Type.Boolean({ description: 'Only unused images.' })),
};
const MemberImageListQuery = Type.Object(paging, closed);
const AdminImageListQuery = Type.Object({
  ...paging, uploader: Type.Optional(Type.String({ maxLength: 64, description: 'Only this member\'s uploads.' })),
}, closed);

const LIST_LIMIT = 25;
const ADMIN_USES = 20;

const fileFields = (upload: UploadRecord) => ({
  id: upload.id, url: uploadPath(upload.id, upload.extension), mimeType: upload.mimeType, sizeBytes: upload.sizeBytes,
  width: upload.width, height: upload.height,
});
const listedFields = (upload: UploadRecord) => ({ ...fileFields(upload), createdAt: upload.createdAt, unusedSince: upload.unusedSince });

function uploaderOf({ uploaderType, uploadedBy, uploaderUsername }: UploadListItem) {
  if (uploaderType !== 'member') return { type: uploaderType };
  if (!uploadedBy) return { type: 'deleted_member' as const };
  return { type: 'member' as const, id: uploadedBy, ...(uploaderUsername ? { username: uploaderUsername } : {}) };
}

/** By kind, then title. */
const inOrder = (a: ImageTarget & UsingContent, b: ImageTarget & UsingContent) =>
  a.targetType.localeCompare(b.targetType) || a.title.localeCompare(b.title) || a.targetId.localeCompare(b.targetId);

export function imageRoutes<Context extends CoreContext>({ images, drafts, roles, settings }: ImagesApp<Context>, context: Context): RouteDefinition[] {
  const setting = (key: string) => settings.settingStates(context).find((state) => state.key === key)!.value;
  const roleAtLeast = roleOrder(roles);

  /** What a use is. The core knows its drafts, the app its content. */
  function contentOf(target: ImageTarget): UsingContent | null {
    if (target.targetType !== DRAFT) return images.content(context, target);
    const draft = draftUse(context.db, target.targetId);
    return draft && { title: draft.title, status: DRAFT, creatorId: draft.memberId, url: drafts?.url({ id: target.targetId, targetId: draft.targetId }) ?? null };
  }

  const usesOf = (upload: UploadRecord) => repo.imageTargets(context.db, upload.id)
    .flatMap((target) => {
      const content = contentOf(target);
      return content ? [{ ...target, ...content }] : [];
    }).sort(inOrder);

  function adminImage(upload: UploadListItem) {
    // That there is a draft, but nothing of it.
    const uses = usesOf(upload).map((use) => (use.targetType === DRAFT ? { ...use, title: '', url: null } : use));
    return { ...listedFields(upload), sha256: upload.sha256, uploader: uploaderOf(upload), useCount: uses.length, uses: uses.slice(0, ADMIN_USES) };
  }

  /** A member's own upload with the uses they may read (SEC-9). */
  const memberImage = (member: AdminMember, upload: UploadListItem) => ({
    ...listedFields(upload), inUse: upload.unusedSince === null,
    uses: usesOf(upload).flatMap((use) => {
      const readable = use.targetType === DRAFT ? use.creatorId === member.id && use : images.readable(context, use, member);
      return readable ? [{ ...use, url: readable.url }] : [];
    }),
  });

  /** The upload a route names, or `404`. */
  function find(id: string): UploadRecord {
    const upload = isUuidV4(id) ? repo.getUpload(context.db, id) : null;
    if (!upload) throw imageNotFound();
    return upload;
  }

  function deleteFor(request: FastifyRequest, upload: UploadRecord, actor: ImageActor): void {
    const useCount = deleteUpload(images, context, upload, actor);
    setAudit(request, { targetType: 'upload', targetId: upload.id, details: { mimeType: upload.mimeType, sizeBytes: upload.sizeBytes, useCount } });
  }

  function requireOwnImages(): void {
    if (setting('uploads.membersManage') !== true) throw new HttpError(403, 'member_images_closed', 'Managing your own images is switched off.');
  }

  /** Stores the image that a form has as `file`. */
  async function receive(request: FastifyRequest, uploader: AdminMember | 'admin') {
    const form = await readMultipart(request, { fileFields: ['file'], maxFileBytes: setting('uploads.maxImageBytes') as number });
    try {
      const file = form.files.get('file');
      if (!file?.data || file.data.length === 0) throw imageRejected();
      const upload = storeUpload(context, uploader, file);
      setAudit(request, { targetType: 'upload', targetId: upload.id, details: { mimeType: upload.mimeType, sizeBytes: upload.sizeBytes, useCount: 0 } });
      return fileFields(upload);
    } finally {
      form.cleanup();
    }
  }

  return [
    ...(images.adminUploads ? [route({
      method: 'POST', url: '/api/admin/uploads', auth: 'admin', writesData: true, rateLimit: 'adminUploads',
      multipart: UploadFormSchema,
      operationId: 'uploadAdminImage', tag: 'images',
      summary: 'Uploads an image (PNG, JPEG, WebP or GIF) for content that the Admin writes.',
      schema: { response: { 201: UploadSchema } },
      handler: async (request, reply) => reply.status(201).send(await receive(request, 'admin')),
    })] : []),

    route({
      method: 'GET', url: '/api/admin/images', auth: 'admin', writesData: false,
      operationId: 'listImages', tag: 'images',
      summary: 'Lists the uploaded images, newest first, with their uploader and uses (UPL-4).',
      schema: { querystring: AdminImageListQuery, response: { 200: AdminImagePageSchema } },
      handler: async ({ query }) => {
        const { items, next } = repo.listUploads(context.db, { ...query, limit: query.limit ?? LIST_LIMIT, after: decodeCursor(query.cursor) });
        return { items: items.map(adminImage), nextCursor: next && encodeCursor(next) };
      },
    }),

    route({
      method: 'GET', url: '/api/admin/images/summary', auth: 'admin', writesData: false,
      operationId: 'getImageSummary', tag: 'images',
      summary: 'Counts the uploaded images and their bytes, all and unused (UPL-4).',
      schema: { response: { 200: ImageSummarySchema } },
      handler: async () => repo.uploadSummary(context.db),
    }),

    route({
      method: 'GET', url: '/api/admin/images/:id/file', auth: 'admin', writesData: false,
      operationId: 'getImageFile', tag: 'images',
      summary: 'Sends an uploaded image for the Admin\'s previews, whatever uses it (UPL-4).',
      schema: { params: ImageIdParams, response: { 200: Type.String({ format: 'binary' }) } },
      handler: async (request, reply) => sendUpload(context, reply, find(request.params.id), 'private, no-store'),
    }),

    route({
      method: 'DELETE', url: '/api/admin/images/:id', auth: 'admin', writesData: true,
      operationId: 'deleteImage', tag: 'images',
      summary: 'Deletes an image, its uses and its file, whatever uses it (UPL-4).',
      schema: { params: ImageIdParams, response: { 204: NoContent } },
      handler: async (request, reply) => {
        deleteFor(request, find(request.params.id), { actorType: 'admin', actorId: null, actorName: getAdmin(context.db)?.username ?? 'admin' });
        return reply.status(204).send(null);
      },
    }),

    route({
      method: 'POST', url: '/api/admin/images/cleanup', auth: 'admin', writesData: true,
      operationId: 'cleanUpImages', tag: 'images',
      summary: 'Deletes every image unused at this moment, however recently it was uploaded (UPL-4).',
      schema: { response: { 200: Type.Object({ deleted: Type.Integer(), bytes: Type.Integer() }) } },
      handler: async (request) => {
        const result = deleteUnused(context, null);
        setAudit(request, { targetType: 'upload', details: result });
        return result;
      },
    }),

    route({
      method: 'GET', url: '/api/member/images', auth: 'member', writesData: false,
      operationId: 'listMemberImages', tag: 'images',
      summary: 'Lists the caller\'s own uploaded images, newest first, with the uses they may read (UPL-5).',
      schema: { querystring: MemberImageListQuery, response: { 200: MemberImagePageSchema } },
      handler: async ({ query, member }) => {
        requireOwnImages();
        const { items, next } = repo.listUploads(context.db, {
          ...query, uploader: member!.id, limit: query.limit ?? LIST_LIMIT, after: decodeCursor(query.cursor),
        });
        return { items: items.map((item) => memberImage(member!, item)), nextCursor: next && encodeCursor(next) };
      },
    }),

    route({
      method: 'DELETE', url: '/api/member/images/:id', auth: 'member', writesData: true,
      operationId: 'deleteMemberImage', tag: 'images',
      summary: 'Deletes one of the caller\'s own images while it is unused or used only in content they created (UPL-5).',
      schema: { params: ImageIdParams, response: { 204: NoContent } },
      handler: async (request, reply) => {
        requireOwnImages();
        const member = request.member!;
        const upload = find(request.params.id);
        if (upload.uploaderType !== 'member' || upload.uploadedBy !== member.id) throw imageNotFound();
        // SQLite runs one write at a time, so the check and the delete see the same uses (UPL-2).
        if (repo.imageTargets(context.db, upload.id).some((target) => contentOf(target)?.creatorId !== member.id)) {
          throw new HttpError(409, 'image_in_use', 'Content you did not create still uses this image. Only the Admin can delete it.');
        }
        deleteFor(request, upload, { actorType: 'member', actorId: member.id, actorName: member.displayName });
        return reply.status(204).send(null);
      },
    }),

    route({
      method: 'POST', url: '/api/member/uploads', auth: 'member', writesData: true, rateLimit: 'memberUploads',
      multipart: UploadFormSchema,
      operationId: 'uploadImage', tag: 'images',
      summary: 'Uploads an image (PNG, JPEG, WebP or GIF) for the caller\'s content.',
      description: `Needs the role ${images.uploadRole}${images.uploadRole === roles.at(-1) ? '' : ' or above'}.`,
      schema: { response: { 201: UploadSchema } },
      handler: async (request, reply) => {
        const member = request.member!;
        if (!roleAtLeast(member.role, images.uploadRole)) throw new HttpError(403, 'forbidden', 'Your role does not upload images.');
        return reply.status(201).send(await receive(request, member));
      },
    }),

    // Not an API route: texts link their images here. Unknown and unreadable uploads are both 404 (SEC-9).
    route({
      method: 'GET', url: '/uploads/:name', auth: 'viewer', writesData: false, hide: true,
      schema: { params: Type.Object({ name: Type.String() }) },
      handler: async (request, reply) => {
        const [, id, extension] = STORED_UPLOAD_NAME.exec(request.params.name) ?? [];
        const upload = id ? repo.getUpload(context.db, id) : null;
        if (!upload || upload.extension !== extension) throw imageNotFound();
        const access = uploadAccess(images, context, upload, request.viewer ?? null);
        if (!access) throw imageNotFound();
        // A public image may be cached briefly; any other never is (its content can change level or be unpublished).
        return sendUpload(context, reply, upload, access === 'public' ? 'public, max-age=300' : 'private, no-store');
      },
    }),
  ];
}
