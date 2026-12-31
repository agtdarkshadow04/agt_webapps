/** The events a reader has bookmarked: their IDs in this browser, and in the CSV file that an export makes. */
import { createBrowserStore } from '@agt/core/lib/browserStore';
import { CsvSyntaxError, parseCsv, writeCsv } from '@agt/core/lib/csv';
import { isUuidV4 } from '@agt/core/lib/validation';
import { isLegacyEventId } from './events';
import type { EventSummary } from './events';

const HEADER = 'EVENT_ID';

/** Version 3 kept the same text under this key, so its readers keep their bookmarks. */
const store = createBrowserStore('agt_event_calendar_bookmarks');

const normalized = (id: string): string | null => {
  const trimmed = id.trim();
  if (isUuidV4(trimmed)) return trimmed.toLowerCase();
  return isLegacyEventId(trimmed) ? trimmed.toUpperCase() : null;
};

/** The IDs of a bookmarks file, each once; null when anything in it is something else. */
export function readBookmarks(csv: string): string[] | null {
  let rows: string[][];
  try {
    rows = parseCsv(csv.replace(/^\uFEFF/, '')).filter((row) => row.some((cell) => cell.trim() !== ''));
  } catch (error: unknown) {
    if (error instanceof CsvSyntaxError) return null;
    throw error;
  }
  const [header, ...entries] = rows;
  if (header?.length !== 1 || header[0].trim() !== HEADER) return null;
  const ids = entries.map((row) => (row.length === 1 ? normalized(row[0]) : null));
  return ids.includes(null) ? null : [...new Set(ids as string[])];
}

export const writeBookmarks = (ids: readonly string[]): string => writeCsv([[HEADER], ...ids.map((id) => [id])]);

export const loadBookmarks = (): string[] => readBookmarks(store.load() ?? HEADER) ?? [];
export const saveBookmarks = (ids: readonly string[]): void => store.save(writeBookmarks(ids));

/** Replaces the four digits that bookmarks from before version 1 have with the IDs of their events. */
export function withoutLegacyIds(ids: readonly string[], events: readonly EventSummary[]): string[] {
  const known = new Map(events.map((event) => [event.legacyId, event.id]));
  return [...new Set(ids.map((id) => known.get(id) ?? id))];
}
