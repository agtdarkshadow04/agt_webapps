/**
 * The image calls (spec §7.4), all through `apiRequest()` (FE-2): uploading an image, the member's
 * My images (UPL-5) and the Admin's Images tab (UPL-4).
 */
import { apiRequest } from './client';
import { withUploadUrls } from './uploads';
import type { UploadMimeType } from './uploads';

/** An uploaded image, as `POST /api/member/uploads` answers: unused until some content uses it. */
export interface Upload {
  id: string;
  /** `/uploads/<id>.<ext>`: put it in a Markdown text, or send `id` for a cover. */
  url: string;
  mimeType: UploadMimeType;
  sizeBytes: number;
  width: number;
  height: number;
}

/** Content that uses an image. The app chooses the types and statuses; `deleted` is the same in every app. */
export interface ImageUse {
  targetType: string;
  targetId: string;
  title: string;
  status: string;
  /** The content's page in the public UI, when the caller has one to open. */
  url: string | null;
}

interface ImageFields {
  id: string;
  url: string;
  mimeType: UploadMimeType;
  sizeBytes: number;
  width: number;
  height: number;
  createdAt: string;
  /** Null while the image is used; otherwise since when it is unused (it is deleted 24 hours later, UPL-3). */
  unusedSince: string | null;
}

export interface MemberImage extends ImageFields {
  inUse: boolean;
  /** Only the uses the member may read: `inUse` can be true while it is empty. */
  uses: ImageUse[];
}

export interface AdminImage extends ImageFields {
  sha256: string;
  uploader: { type: 'admin' | 'member' | 'anonymous' | 'deleted_member'; id?: string; username?: string };
  useCount: number;
  uses: ImageUse[];
}

export interface ImagePage<T> { items: T[]; nextCursor: string | null }
export interface ImageSummary { count: number; totalBytes: number; unusedCount: number; unusedBytes: number }

const query = (cursor: string | null, unused: boolean) => {
  const params = new URLSearchParams();
  if (cursor) params.set('cursor', cursor);
  if (unused) params.set('unused', 'true');
  const text = params.toString();
  return text ? `?${text}` : '';
};

function upload(path: string, file: File): Promise<Upload> {
  const body = new FormData();
  body.append('file', file);
  return apiRequest<Upload>(path, { method: 'POST', body });
}

/** Uploads an image for the member's content. */
export const uploadImage = (file: File): Promise<Upload> => upload('/api/member/uploads', file);

/** Uploads an image for content that the Admin writes, in an app with `adminUploads`. */
export const uploadAdminImage = (file: File): Promise<Upload> => upload('/api/admin/uploads', file);

export const listMyImages = (cursor: string | null, unused: boolean, signal?: AbortSignal) =>
  apiRequest<ImagePage<MemberImage>>(`/api/member/images${query(cursor, unused)}`, { signal });

export const deleteMyImage = (id: string) => apiRequest<null>(`/api/member/images/${encodeURIComponent(id)}`, { method: 'DELETE' });

export const listAdminImages = (cursor: string | null, unused: boolean, signal?: AbortSignal) =>
  apiRequest<ImagePage<AdminImage>>(`/api/admin/images${query(cursor, unused)}`, { signal });

export const imageSummary = (signal?: AbortSignal) => apiRequest<ImageSummary>('/api/admin/images/summary', { signal });

export const deleteAdminImage = (id: string) => apiRequest<null>(`/api/admin/images/${encodeURIComponent(id)}`, { method: 'DELETE' });

export const cleanUpImages = () => apiRequest<{ deleted: number; bytes: number }>('/api/admin/images/cleanup', { method: 'POST' });

/** The Admin's preview of an image (UPL-4): the image route never reads the Admin cookie (MEM-5). */
export const adminImageFile = (id: string) => `/api/admin/images/${encodeURIComponent(id)}/file`;

/**
 * A Markdown text, or an image's address, with the uploads at the Admin's route: the Admin sees those of unpublished content
 * only there.
 */
export const withAdminImages = (text: string): string => withUploadUrls(text, (id) => `${window.location.origin}${adminImageFile(id)}`);
