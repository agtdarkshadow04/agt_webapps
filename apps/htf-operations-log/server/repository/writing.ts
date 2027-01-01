/** The SQL of writing and review: logs in every status, their history, and the changes proposed to published ones. */
import { randomUUID } from 'node:crypto';
import { parseUploadUrl } from '@agt/core/lib/uploads';
import type { PagePosition } from '@agt/core/server/cursor';
import { assertDataWrite } from '@agt/core/server/dataWrite';
import { deleteDraftsOf } from '@agt/core/server/repository/drafts';
import { recordImageUses } from '@agt/core/server/repository/uploads';
import type { Db } from '@agt/core/server/sqlite';
import { deleteDiscordMessages } from '@agt/discord/server/outbox';
import type { LogStatus, LogViewer, RevisionStatus } from '../../src/lib/logRules';
import { LOG_STATUSES, isReviewer } from '../../src/lib/logRules';
import type { LogFilters } from '../../src/lib/logSearch';
import type { LogAction, LogContent, LogCounts, LogEvent, LogImage, LogNames, LogStatusCounts, ManagedLog } from '../../src/lib/logs';
import { LOG, REVISION, conditionsOf, logNames, now, writeParts } from '../repository';

const OPEN = "('submitted', 'changes_requested')";

/** `canSeeLog()` as a condition on `logs`. */
const VISIBLE = "(author_id = @viewerId OR (@reviewer = 1 AND status <> 'draft'))";
const viewerValues = (viewer: LogViewer) => ({ viewerId: viewer.kind === 'member' ? viewer.id : null, reviewer: isReviewer(viewer) ? 1 : 0 });

const COLUMNS = `id, status, version, title, body, start_date AS startDate, end_date AS endDate, significance, event_type AS eventType, galaxy,
  region, system, planet, coordinates, planet_index AS planetIndex, reporting_traveller AS reportingTraveller,
  mentioned_travellers AS mentionedTravellers, mentioned_civilizations AS mentionedCivilizations, author_id AS authorId,
  (SELECT display_name FROM members WHERE members.id = author_id) AS authorName, submitted_at AS submittedAt, published_at AS publishedAt,
  created_at AS createdAt, updated_at AS updatedAt, (SELECT status FROM log_revisions r WHERE r.log_id = logs.id AND r.status IN ${OPEN}) AS proposalStatus`;

function withParts(db: Db, row: Omit<ManagedLog, 'links' | 'images'>): ManagedLog {
  return {
    ...row,
    links: db.prepare('SELECT url FROM log_links WHERE log_id = ? ORDER BY position').pluck().all(row.id) as string[],
    images: db.prepare('SELECT url, caption, credit FROM log_images WHERE log_id = ? ORDER BY position').all(row.id) as LogImage[],
  };
}

export function getManagedLog(db: Db, id: string): ManagedLog | null {
  const row = db.prepare(`SELECT ${COLUMNS} FROM logs WHERE id = ?`).get(id) as ManagedLog | undefined;
  return row ? withParts(db, row) : null;
}

/** Whether everyone could read the log before, even if they cannot now. */
export const wasPublished = (db: Db, id: string): boolean =>
  db.prepare('SELECT 1 FROM logs WHERE id = ? AND first_published_at IS NOT NULL').get(id) !== undefined;

/** A log or its open change is in the status. */
const statusCondition = (status: string) =>
  `(status = '${status}' OR id IN (SELECT log_id FROM log_revisions WHERE status = '${status}'))`;
const STATUS_CONDITIONS: Record<string, string> = {
  submitted: statusCondition('submitted'), changes_requested: statusCondition('changes_requested'),
  draft: "status = 'draft'", published: "status = 'published'", rejected: "status = 'rejected'", unpublished: "status = 'unpublished'",
};

/** Since when a log has waited for review. */
const WAITING = "CASE WHEN status = 'submitted' THEN submitted_at ELSE (SELECT submitted_at FROM log_revisions r WHERE r.log_id = logs.id AND r.status = 'submitted') END";

/**
 * A page of the logs that the viewer sees and the filters let through, the last changed first. The logs to review are in
 * the order they were submitted instead, so none waits forever.
 */
export function listManagedLogs(db: Db, { viewer, filters, limit, after }: { viewer: LogViewer; filters: LogFilters; limit: number; after: PagePosition | null }):
  { items: ManagedLog[]; next: PagePosition | null; total: number } {
  const { where, values } = conditionsOf(filters, [
    VISIBLE, ...(filters.author ? ['author_id = @viewerId'] : []), ...(STATUS_CONDITIONS[filters.status] ? [STATUS_CONDITIONS[filters.status]] : []),
  ].join(' AND '));
  const all = { ...values, ...viewerValues(viewer) };
  const total = db.prepare(`SELECT count(*) FROM logs WHERE ${where}`).pluck().get(all) as number;
  const [key, than, order] = filters.status === 'submitted' ? [WAITING, '>', 'ASC'] : ['updated_at', '<', 'DESC'];
  const rows = db.prepare(`SELECT * FROM (SELECT ${COLUMNS}, ${key} AS position FROM logs WHERE ${where})
    WHERE @at IS NULL OR position ${than} @at OR (position = @at AND id ${than} @id) ORDER BY position ${order}, id ${order} LIMIT @take`)
    .all({ ...all, at: after?.createdAt ?? null, id: after?.id ?? null, take: limit + 1 }) as (ManagedLog & { position: string })[];
  const last = rows.length > limit ? rows[limit - 1] : null;
  return { items: rows.slice(0, limit).map(({ position: _position, ...row }) => withParts(db, row)), next: last && { createdAt: last.position, id: last.id }, total };
}

/** The names in every log that the viewer sees. */
export const managedLogNames = (db: Db, viewer: LogViewer): LogNames => logNames(db, VISIBLE, viewerValues(viewer));

export function logCounts(db: Db, viewer: LogViewer): LogCounts {
  // A log and the open change of a published one are never both waiting.
  const count = (where: string, ...values: (string | null)[]) => db.prepare(`SELECT count(*) FROM
    (SELECT 1 FROM logs WHERE ${where} UNION ALL SELECT 1 FROM log_revisions WHERE ${where})`).pluck().get(...values, ...values) as number;
  return {
    changesRequested: viewer.kind === 'member' ? count("status = 'changes_requested' AND author_id = ?", viewer.id) : 0,
    review: isReviewer(viewer) ? count("status = 'submitted'") : null,
  };
}

/** How many logs each status has, with the same conditions as the list; `any` leaves the drafts out. */
export function logStatusCounts(db: Db): LogStatusCounts {
  const count = (where: string) => db.prepare(`SELECT count(*) FROM logs WHERE ${where}`).pluck().get() as number;
  const counts = Object.fromEntries(LOG_STATUSES.map((status) => [status, count(STATUS_CONDITIONS[status])])) as Record<LogStatus, number>;
  return { ...counts, any: count("status <> 'draft'") };
}

/**
 * Logs that may be about the same event: one with the same title, and one with the same start date and system. Only
 * logs that the viewer may read count, so a notice never gives away a log in review.
 */
export function similarLogs(db: Db, log: { id: string | null } & Pick<LogContent, 'title' | 'startDate' | 'system'>, viewer: LogViewer) {
  const first = (where: string) => db.prepare(`SELECT title FROM logs WHERE (status = 'published' OR ${VISIBLE}) AND id IS NOT @id AND ${where}
    ORDER BY status = 'published' DESC, start_date DESC, id LIMIT 1`).pluck()
    .get({ ...viewerValues(viewer), id: log.id, title: log.title, startDate: log.startDate, system: log.system }) as string | undefined;
  return {
    title: log.title ? first('trim(title) = @title COLLATE NOCASE') : undefined,
    dateAndSystem: log.system ? first('start_date = @startDate AND trim(system) = @system COLLATE NOCASE') : undefined,
  };
}

// ------------------------------------------------------------------ changes

/** Replaces what a log says, unless it has changed since `version`. */
export function updateLogContent(db: Db, id: string, version: number, log: LogContent): boolean {
  assertDataWrite('updateLogContent()');
  return db.transaction(() => {
    const { changes } = db.prepare(`UPDATE logs SET title = @title, body = @body, start_date = @startDate, end_date = @endDate, significance = @significance,
        event_type = @eventType, galaxy = @galaxy, region = @region, system = @system, planet = @planet, coordinates = @coordinates,
        planet_index = @planetIndex, reporting_traveller = @reportingTraveller, mentioned_travellers = @mentionedTravellers,
        mentioned_civilizations = @mentionedCivilizations, version = version + 1, updated_at = @now
      WHERE id = @id AND version = @version`).run({ ...log, links: null, images: null, id, version, now: now() });
    if (changes > 0) writeParts(db, id, log);
    return changes > 0;
  })();
}

/**
 * Puts a log in another status, unless it has changed since `version`. Its first submission or publication gives it its
 * place in the published CSV, which it keeps, and its first publication is remembered.
 */
export function updateLogStatus(db: Db, id: string, version: number, status: LogStatus): boolean {
  assertDataWrite('updateLogStatus()');
  return db.prepare(`UPDATE logs SET status = @status, version = version + 1, updated_at = @now,
      sort_key = CASE WHEN @status IN ('submitted', 'published') THEN coalesce(sort_key, (SELECT coalesce(max(sort_key), 0) + 1 FROM logs)) ELSE sort_key END,
      submitted_at = CASE WHEN @status = 'submitted' THEN @now ELSE submitted_at END,
      published_at = CASE WHEN @status = 'published' THEN @now ELSE published_at END,
      first_published_at = CASE WHEN @status = 'published' THEN coalesce(first_published_at, @now) ELSE first_published_at END
    WHERE id = @id AND version = @version`).run({ id, version, status, now: now() }).changes > 0;
}

/** Deletes a log with its history, its proposed changes, members' private drafts of it and what waits for Discord, unless it has changed since `version`. */
export function deleteLog(db: Db, id: string, version: number): boolean {
  assertDataWrite('deleteLog()');
  return db.transaction(() => {
    const revisions = db.prepare('SELECT id FROM log_revisions WHERE log_id = ?').pluck().all(id) as string[];
    if (db.prepare('DELETE FROM logs WHERE id = ? AND version = ?').run(id, version).changes === 0) return false;
    db.prepare('DELETE FROM logs_fts WHERE log_id = ?').run(id);
    deleteDiscordMessages(db, id);
    deleteDraftsOf(db, id);
    recordImageUses(db, { targetType: LOG, targetId: id }, []);
    for (const revision of revisions) recordImageUses(db, { targetType: REVISION, targetId: revision }, []);
    return true;
  })();
}

// ------------------------------------------------------------------ history

export interface EventActor { actorType: 'member' | 'admin'; actorId: string | null; actorName: string }

export function insertLogEvent(db: Db, logId: string, { actorType, actorId, actorName }: EventActor, action: LogAction, note = ''): void {
  assertDataWrite('insertLogEvent()');
  db.prepare('INSERT INTO log_events (id, log_id, actor_type, actor_id, actor_name, action, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(randomUUID(), logId, actorType, actorId, actorName, action, note, now());
}

/** The oldest first. */
export const listLogEvents = (db: Db, logId: string): LogEvent[] =>
  db.prepare(`SELECT id, actor_name AS actorName, action, note, created_at AS createdAt FROM log_events
    WHERE log_id = ? ORDER BY created_at, rowid`).all(logId) as LogEvent[];

// ------------------------------------------------------------------ proposed changes

export interface OpenRevision {
  id: string;
  authorType: 'member' | 'admin';
  authorId: string | null;
  authorName: string;
  content: LogContent;
  status: 'submitted' | 'changes_requested';
  version: number;
  submittedAt: string;
}

/** The change of a published log that is not decided yet; there is at most one. */
export function getOpenRevision(db: Db, logId: string): OpenRevision | null {
  const row = db.prepare(`SELECT id, author_type AS authorType, author_id AS authorId, author_name AS authorName, content, status, version,
      submitted_at AS submittedAt FROM log_revisions WHERE log_id = ? AND status IN ${OPEN}`).get(logId) as (Omit<OpenRevision, 'content'> & { content: string }) | undefined;
  return row ? { ...row, content: JSON.parse(row.content) as LogContent } : null;
}

const usesOf = (content: LogContent) => content.images.map(({ url }) => parseUploadUrl(url)?.id).filter((id) => id !== undefined);

export function insertRevision(db: Db, log: { id: string; version: number }, { actorType, actorId, actorName }: EventActor, content: LogContent): void {
  assertDataWrite('insertRevision()');
  const id = randomUUID();
  db.transaction(() => {
    db.prepare(`INSERT INTO log_revisions (id, log_id, author_type, author_id, author_name, content, base_version, status, submitted_at, created_at, updated_at)
      VALUES (@id, @logId, @actorType, @actorId, @actorName, @content, @baseVersion, 'submitted', @now, @now, @now)`)
      .run({ id, logId: log.id, actorType, actorId, actorName, content: JSON.stringify(content), baseVersion: log.version, now: now() });
    recordImageUses(db, { targetType: REVISION, targetId: id }, usesOf(content));
  })();
}

/** Replaces what an open change says, which submits it again if it was sent back. */
export function updateRevision(db: Db, id: string, version: number, baseVersion: number, content: LogContent): boolean {
  assertDataWrite('updateRevision()');
  return db.transaction(() => {
    const { changes } = db.prepare(`UPDATE log_revisions SET content = @content, base_version = @baseVersion, version = version + 1, updated_at = @now,
        submitted_at = CASE WHEN status = 'submitted' THEN submitted_at ELSE @now END, status = 'submitted'
      WHERE id = @id AND version = @version AND status IN ${OPEN}`).run({ id, version, baseVersion, content: JSON.stringify(content), now: now() });
    if (changes > 0) recordImageUses(db, { targetType: REVISION, targetId: id }, usesOf(content));
    return changes > 0;
  })();
}

/** Decides an open change, or sends it back. A decided one shows its images no longer. */
export function updateRevisionStatus(db: Db, id: string, version: number, status: RevisionStatus): boolean {
  assertDataWrite('updateRevisionStatus()');
  return db.transaction(() => {
    const { changes } = db.prepare(`UPDATE log_revisions SET status = ?, version = version + 1, updated_at = ? WHERE id = ? AND version = ?`)
      .run(status, now(), id, version);
    if (changes > 0 && status !== 'changes_requested') recordImageUses(db, { targetType: REVISION, targetId: id }, []);
    return changes > 0;
  })();
}

/** Takes an open change back, as if it had never been. */
export function deleteRevision(db: Db, id: string, version: number): boolean {
  assertDataWrite('deleteRevision()');
  return db.transaction(() => {
    const { changes } = db.prepare('DELETE FROM log_revisions WHERE id = ? AND version = ?').run(id, version);
    if (changes > 0) recordImageUses(db, { targetType: REVISION, targetId: id }, []);
    return changes > 0;
  })();
}
