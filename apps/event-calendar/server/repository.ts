/** All SQL of the calendar's own tables. */
import { uploadPath } from '@agt/core/lib/uploads';
import type { UploadExtension } from '@agt/core/lib/uploads';
import { assertDataWrite } from '@agt/core/server/dataWrite';
import type { Db } from '@agt/core/server/sqlite';
import type { CalendarChange, CalendarEvent, EventStatus, EventSummary, Holiday } from '../src/lib/events';

/** What an image belongs to when an event shows it. */
export const EVENT = 'event';

export const SUMMARY = `e.id, e.legacy_id AS legacyId, e.name, e.type, e.civilization, e.start_utc AS start, e.end_utc AS end,
  e.galaxy, e.region, e.system, e.planet, e.portal_code AS portalCode`;

/** Every published event without its texts, the first to start first. */
export const listPublishedEvents = (db: Db): EventSummary[] =>
  db.prepare(`SELECT ${SUMMARY} FROM events e WHERE e.status = 'published' ORDER BY e.start_utc, e.id`).all() as EventSummary[];

type EventRow = EventSummary & { description: string; links: string; coverId: string | null; coverExtension: UploadExtension | null };

/** A published event by its ID, or by its `legacy_id`. */
export function getPublishedEvent(db: Db, id: string): CalendarEvent | null {
  const row = db.prepare(`SELECT ${SUMMARY}, e.description, e.links, u.id AS coverId, u.extension AS coverExtension
    FROM events e LEFT JOIN uploads u ON u.id = e.cover_image_id
    WHERE e.status = 'published' AND (e.id = @id OR e.legacy_id = @id)`).get({ id }) as EventRow | undefined;
  if (!row) return null;
  const { coverId, coverExtension, links, ...event } = row;
  return { ...event, links: JSON.parse(links) as string[], coverUrl: coverId && uploadPath(coverId, coverExtension!) };
}

/** The published holidays through the year. */
export const listPublishedHolidays = (db: Db): Holiday[] =>
  db.prepare(`SELECT id, name, civilization, date, type FROM national_holidays WHERE published = 1
    ORDER BY substr(date, 6), name, id`).all() as Holiday[];

/** The published entries of the change log, the newest first. A comma or a new line in one starts the next change. */
export const listPublishedChanges = (db: Db): CalendarChange[] =>
  (db.prepare('SELECT id, date, changes FROM changelog WHERE published = 1 ORDER BY date DESC, created_at DESC, id').all() as { id: string; date: string; changes: string }[])
    .map(({ changes, ...entry }) => ({ ...entry, changes: changes.split(/[,\n]/).map((change) => change.trim()).filter(Boolean) }));

/** The event that shows an image, whatever its status. */
export const getEventOfImage = (db: Db, id: string) =>
  (db.prepare('SELECT id, name, status, submitted_by_member_id AS submittedById FROM events WHERE id = ?').get(id) as
    { id: string; name: string; status: EventStatus; submittedById: string | null } | undefined) ?? null;

/** Leaves the events without a cover that had one of these images, before the images go. */
export function removeCovers(db: Db, uploadIds: readonly string[]): void {
  assertDataWrite('removeCovers');
  db.prepare(`UPDATE events SET cover_image_id = NULL, version = version + 1, updated_at = ?
    WHERE cover_image_id IN (SELECT value FROM json_each(?))`).run(new Date().toISOString(), JSON.stringify(uploadIds));
}

/** For the report before a restore. */
export function contentCounts(db: Db): Record<string, number> {
  const count = (table: string) => (db.prepare(`SELECT count(*) AS count FROM ${table}`).get() as { count: number }).count;
  return { members: count('members'), events: count('events'), holidays: count('national_holidays'), changelog: count('changelog') };
}
