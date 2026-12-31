/** The SQL of events that are submitted and reviewed. A write of an event records the images it uses. */
import { randomUUID } from 'node:crypto';
import { uploadPath } from '@agt/core/lib/uploads';
import type { UploadExtension } from '@agt/core/lib/uploads';
import type { PagePosition } from '@agt/core/server/cursor';
import { assertDataWrite } from '@agt/core/server/dataWrite';
import { uploadIdsInMarkdown } from '@agt/core/server/markdownUploads';
import { recordImageUses } from '@agt/core/server/repository/uploads';
import type { Db } from '@agt/core/server/sqlite';
import type { EventContent, EventStatus, ManagedEvent, ManagedEventSummary } from '../../src/lib/events';
import { EVENT, SUMMARY } from '../repository';

/** With who submitted it, for the rules. A visitor's AGT username is not in it: only the Admin sees that. */
export type EventRecord = Omit<ManagedEvent, 'actions'> & { submittedById: string | null };

const MANAGED = `${SUMMARY}, e.status, m.display_name AS submittedBy, e.created_at AS submittedAt, u.id AS coverImageId, u.extension AS coverExtension`;
const FROM = 'FROM events e LEFT JOIN members m ON m.id = e.submitted_by_member_id LEFT JOIN uploads u ON u.id = e.cover_image_id';

type Cover = { coverImageId: string | null; coverExtension: UploadExtension | null };
const coverUrl = ({ coverImageId, coverExtension }: Cover) => coverImageId && uploadPath(coverImageId, coverExtension!);

/** An event by its ID or its `legacy_id`, whatever its status. */
export function getEventRecord(db: Db, id: string): EventRecord | null {
  const row = db.prepare(`SELECT ${MANAGED}, e.description, e.links, e.version, e.submitted_by_member_id AS submittedById ${FROM} WHERE e.id = @id OR e.legacy_id = @id`)
    .get({ id }) as (Omit<EventRecord, 'links' | 'coverUrl'> & Cover & { links: string }) | undefined;
  if (!row) return null;
  const { coverExtension, links, ...event } = row;
  return { ...event, links: JSON.parse(links) as string[], coverUrl: coverUrl({ coverExtension, coverImageId: event.coverImageId }) };
}

/** A member's own events, or everything that waits for review: the newest first. */
export function listManagedEvents(db: Db, { submittedBy, limit, after }: { submittedBy: string | null; limit: number; after: PagePosition | null }):
  { items: ManagedEventSummary[]; next: PagePosition | null } {
  const rows = db.prepare(`SELECT ${MANAGED} ${FROM}
    WHERE ${submittedBy === null ? "e.status = 'pending'" : 'e.submitted_by_member_id = @submittedBy'}
      AND (@afterAt IS NULL OR e.created_at < @afterAt OR (e.created_at = @afterAt AND e.id < @afterId))
    ORDER BY e.created_at DESC, e.id DESC LIMIT @take`)
    .all({ ...(submittedBy === null ? {} : { submittedBy }), afterAt: after?.createdAt ?? null, afterId: after?.id ?? null, take: limit + 1 }) as
    (Omit<ManagedEventSummary, 'coverUrl'> & Cover)[];
  const items = rows.slice(0, limit).map(({ coverImageId, coverExtension, ...event }) => ({ ...event, coverUrl: coverUrl({ coverImageId, coverExtension }) }));
  const last = items.at(-1);
  return { items, next: rows.length > limit && last ? { createdAt: last.submittedAt, id: last.id } : null };
}

export const countPendingEvents = (db: Db): number =>
  (db.prepare("SELECT count(*) AS count FROM events WHERE status = 'pending'").get() as { count: number }).count;

const columnsOf = ({ start, end, links, ...event }: EventContent) => ({ ...event, start, end, links: JSON.stringify(links), now: new Date().toISOString() });

/** The images an event shows: its cover, and those in its description. */
export const imagesOf = ({ coverImageId, description }: Pick<EventContent, 'coverImageId' | 'description'>): string[] =>
  [...new Set([...(coverImageId ? [coverImageId] : []), ...uploadIdsInMarkdown(description)])];

/** Stores an event that waits for review, of a member or of whoever gave an AGT username. */
export function insertPendingEvent(db: Db, event: EventContent, submitter: { memberId: string } | { agtUsername: string }): string {
  assertDataWrite('insertPendingEvent()');
  const id = randomUUID();
  db.transaction(() => {
    db.prepare(`INSERT INTO events (id, status, name, type, civilization, start_utc, end_utc, description, links, cover_image_id, galaxy, region, system, planet, portal_code,
        submitted_by_member_id, submitter_agt_username, created_at, updated_at)
      VALUES (@id, 'pending', @name, @type, @civilization, @start, @end, @description, @links, @coverImageId, @galaxy, @region, @system, @planet, @portalCode,
        @memberId, @agtUsername, @now, @now)`).run({ ...columnsOf(event), id, memberId: null, agtUsername: null, ...submitter });
    recordImageUses(db, { targetType: EVENT, targetId: id }, imagesOf(event));
  })();
  return id;
}

/** False if the event has another version by now, as for the other writes. */
export function updateEvent(db: Db, id: string, version: number, event: EventContent): boolean {
  assertDataWrite('updateEvent()');
  return db.transaction(() => {
    const { changes } = db.prepare(`UPDATE events SET name = @name, type = @type, civilization = @civilization, start_utc = @start, end_utc = @end, description = @description,
        links = @links, cover_image_id = @coverImageId, galaxy = @galaxy, region = @region, system = @system, planet = @planet, portal_code = @portalCode,
        version = version + 1, updated_at = @now
      WHERE id = @id AND version = @version`).run({ ...columnsOf(event), id, version });
    if (changes > 0) recordImageUses(db, { targetType: EVENT, targetId: id }, imagesOf(event));
    return changes > 0;
  })();
}

export function setEventStatus(db: Db, id: string, version: number, status: EventStatus): boolean {
  assertDataWrite('setEventStatus()');
  return db.prepare('UPDATE events SET status = ?, version = version + 1, updated_at = ? WHERE id = ? AND version = ?')
    .run(status, new Date().toISOString(), id, version).changes > 0;
}

/** Its images are unused from now on. */
export function deleteEvent(db: Db, id: string, version: number): boolean {
  assertDataWrite('deleteEvent()');
  return db.transaction(() => {
    const { changes } = db.prepare('DELETE FROM events WHERE id = ? AND version = ?').run(id, version);
    if (changes > 0) recordImageUses(db, { targetType: EVENT, targetId: id }, []);
    return changes > 0;
  })();
}

/** Remembers a solved captcha until it expires. False if it is known already. */
export function markCaptchaUsed(db: Db, challengeId: string, expiresAt: string): boolean {
  assertDataWrite('markCaptchaUsed()');
  const now = new Date().toISOString();
  db.prepare('DELETE FROM altcha_used WHERE expires_at < ?').run(now);
  return db.prepare('INSERT OR IGNORE INTO altcha_used (challenge_id, expires_at, created_at, updated_at) VALUES (?, ?, ?, ?)')
    .run(challengeId, expiresAt, now, now).changes > 0;
}
