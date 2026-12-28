/** Where a list that is newest first stopped, as the opaque cursor of its next page (API-8). */
import { isUuidV4 } from '../lib/validation';
import { HttpError } from './http';

/** The last item's time, and its ID, which breaks ties. */
export interface PagePosition { createdAt: string; id: string }

export const encodeCursor = ({ createdAt, id }: PagePosition): string => Buffer.from(JSON.stringify([createdAt, id])).toString('base64url');

/** Null for the first page. A cursor that is not one of ours is a wrong request. */
export function decodeCursor(cursor: string | undefined): PagePosition | null {
  if (cursor === undefined) return null;
  try {
    const value: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (Array.isArray(value) && value.length === 2 && typeof value[0] === 'string' && typeof value[1] === 'string' && isUuidV4(value[1])) {
      return { createdAt: value[0], id: value[1] };
    }
  } catch {
    // Unreadable is wrong too.
  }
  throw new HttpError(400, 'invalid_request', 'The cursor is invalid.');
}
