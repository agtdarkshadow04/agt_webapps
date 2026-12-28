/** Where a list stopped, as the opaque cursor of its next page (API-8). */
import { isUuidV4 } from '../lib/validation';
import { HttpError } from './http';

const invalid = () => new HttpError(400, 'invalid_request', 'The cursor is invalid.');
const isId = (value: unknown): value is string => typeof value === 'string' && isUuidV4(value);

function valuesOf(cursor: string): unknown[] {
  try {
    const value: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (Array.isArray(value)) return value;
  } catch {
    // Unreadable is wrong too.
  }
  throw invalid();
}

/** In a list that is newest first: the last item's time, and its ID, which breaks ties. */
export interface PagePosition { createdAt: string; id: string }

export const encodeCursor = ({ createdAt, id }: PagePosition): string => Buffer.from(JSON.stringify([createdAt, id])).toString('base64url');

/** Null for the first page. A cursor that is not one of ours is a wrong request. */
export function decodeCursor(cursor: string | undefined): PagePosition | null {
  if (cursor === undefined) return null;
  const value = valuesOf(cursor);
  if (value.length === 2 && typeof value[0] === 'string' && isId(value[1])) return { createdAt: value[0], id: value[1] };
  throw invalid();
}

/** In a list that the reader sorts, with pinned items first: the last item's pinned flag, its value of the sort, and its ID. */
export interface SortedPosition { pinned: number; key: string; id: string }

/** The cursor carries the sort, so a page never continues the order of another one. */
export const encodeSortedCursor = ({ sort, order }: { sort: string; order: string }, { pinned, key, id }: SortedPosition): string =>
  Buffer.from(JSON.stringify([sort, order, pinned, key, id])).toString('base64url');

/** Null for the first page. A cursor that is not one of ours, or of another sort, is a wrong request. */
export function decodeSortedCursor(cursor: string | undefined, { sort, order }: { sort: string; order: string }): SortedPosition | null {
  if (cursor === undefined) return null;
  const value = valuesOf(cursor);
  if (value.length === 5 && value[0] === sort && value[1] === order && (value[2] === 0 || value[2] === 1) && typeof value[3] === 'string' && isId(value[4])) {
    return { pinned: value[2], key: value[3], id: value[4] };
  }
  throw invalid();
}
