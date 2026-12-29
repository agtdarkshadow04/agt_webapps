/** All SQL of the app's own tables. */
import { randomUUID } from 'node:crypto';
import { parseUploadUrl } from '@agt/core/lib/uploads';
import type { PagePosition } from '@agt/core/server/cursor';
import { assertDataWrite } from '@agt/core/server/dataWrite';
import type { ImageActor } from '@agt/core/server/images';
import { recordImageUses } from '@agt/core/server/repository/uploads';
import type { Db } from '@agt/core/server/sqlite';
import { normalizeName, splitNames } from '../src/lib/logFields';
import type { LogStatus } from '../src/lib/logRules';
import type { LogImage, OperationsLog } from '../src/lib/logs';
import type { CsvLog } from '../src/lib/processedLogsCsv';

/** What an image belongs to. */
export const LOG = 'log';
export const REVISION = 'revision';

const now = () => new Date().toISOString();

/** What a log says, exactly as the published CSV needs it: empty text for what is not given, never null. */
export interface LogContent {
  title: string;
  body: string;
  startDate: string;
  endDate: string;
  significance: string;
  eventType: string;
  galaxy: string;
  region: string;
  system: string;
  planet: string;
  coordinates: string;
  planetIndex: number | null;
  reportingTraveller: string;
  /** Separated by commas. */
  mentionedTravellers: string;
  mentionedCivilizations: string;
  /** Up to five and up to three, by position: a log from the sheet can have an empty first one. */
  links: string[];
  images: LogImage[];
}

export interface NewLog extends LogContent {
  status: LogStatus;
  /** The place in the CSV: the sheet's order, then the order of submission. */
  sortKey: number | null;
  submittedAt: string | null;
  publishedAt: string | null;
  /** The row of the sheet that an imported log came from. */
  importKey?: string | null;
  /** Null for an imported log, and once the member is deleted. */
  authorId?: string | null;
}

interface LogRow {
  id: string;
  title: string;
  body: string;
  start_date: string;
  end_date: string;
  significance: string;
  event_type: string;
  galaxy: string;
  region: string;
  system: string;
  planet: string;
  coordinates: string;
  planet_index: number | null;
  reporting_traveller: string;
  mentioned_travellers: string;
  mentioned_civilizations: string;
  published_at: string;
}

const LOG_COLUMNS = `id, title, body, start_date, end_date, significance, event_type, galaxy, region, system, planet,
  coordinates, planet_index, reporting_traveller, mentioned_travellers, mentioned_civilizations, published_at`;

/** A log's names, for the pages of travellers and civilizations, and its entry in the search. */
function writeIndexes(db: Db, id: string, log: LogContent): void {
  db.prepare('DELETE FROM log_names WHERE log_id = ?').run(id);
  const insertName = db.prepare('INSERT OR IGNORE INTO log_names (log_id, kind, name, normalized_name) VALUES (?, ?, ?, ?)');
  const names = [
    ...splitNames(log.mentionedTravellers).map((name) => ({ kind: 'mentioned_traveller', name })),
    ...splitNames(log.mentionedCivilizations).map((name) => ({ kind: 'civilization', name })),
  ];
  const reporter = log.reportingTraveller.trim();
  if (reporter) names.unshift({ kind: 'reporting_traveller', name: reporter });
  for (const { kind, name } of names) insertName.run(id, kind, name, normalizeName(name));
  db.prepare('DELETE FROM logs_fts WHERE log_id = ?').run(id);
  db.prepare('INSERT INTO logs_fts (log_id, title, body, places, names) VALUES (?, ?, ?, ?, ?)').run(
    id, log.title, log.body, [log.galaxy, log.region, log.system, log.planet].filter(Boolean).join(' '), names.map(({ name }) => name).join(' '),
  );
}

/** Replaces a log's links, images and everything derived from its text. */
function writeParts(db: Db, id: string, log: LogContent): void {
  db.prepare('DELETE FROM log_links WHERE log_id = ?').run(id);
  db.prepare('DELETE FROM log_images WHERE log_id = ?').run(id);
  const insertLink = db.prepare('INSERT INTO log_links (log_id, position, url) VALUES (?, ?, ?)');
  log.links.forEach((url, index) => insertLink.run(id, index + 1, url));
  const insertImage = db.prepare('INSERT INTO log_images (log_id, position, url, caption, credit, upload_id) VALUES (?, ?, ?, ?, ?, ?)');
  const uploads = log.images.map(({ url }) => parseUploadUrl(url)?.id ?? null);
  log.images.forEach(({ url, caption, credit }, index) => insertImage.run(id, index + 1, url, caption, credit, uploads[index]));
  recordImageUses(db, { targetType: LOG, targetId: id }, uploads.filter((upload) => upload !== null));
  writeIndexes(db, id, log);
}

export function insertLog(db: Db, log: NewLog): string {
  assertDataWrite('insertLog()');
  const id = randomUUID();
  db.transaction(() => {
    db.prepare(`INSERT INTO logs (id, status, title, body, start_date, end_date, significance, event_type, galaxy, region, system, planet,
        coordinates, planet_index, reporting_traveller, mentioned_travellers, mentioned_civilizations, sort_key, submitted_at,
        published_at, first_published_at, import_key, author_id, created_at, updated_at)
      VALUES (@id, @status, @title, @body, @startDate, @endDate, @significance, @eventType, @galaxy, @region, @system, @planet,
        @coordinates, @planetIndex, @reportingTraveller, @mentionedTravellers, @mentionedCivilizations, @sortKey, @submittedAt,
        @publishedAt, @publishedAt, @importKey, @authorId, @now, @now)`)
      .run({ importKey: null, authorId: null, ...log, links: null, images: null, id, now: now() });
    writeParts(db, id, log);
  })();
  return id;
}

function toLog(db: Db, row: LogRow): OperationsLog {
  const links = db.prepare("SELECT url FROM log_links WHERE log_id = ? AND url <> '' ORDER BY position").pluck().all(row.id) as string[];
  const images = db.prepare("SELECT url, caption, credit FROM log_images WHERE log_id = ? AND url <> '' ORDER BY position").all(row.id) as LogImage[];
  return {
    id: row.id, title: row.title, body: row.body, startDate: row.start_date, endDate: row.end_date,
    significance: row.significance, eventType: row.event_type,
    // Text from the sheet can have spaces around it, which the CSV keeps.
    galaxy: row.galaxy.trim(), region: row.region.trim(), system: row.system.trim(), planet: row.planet.trim(),
    coordinates: row.coordinates.trim(), planetIndex: row.planet_index, reportingTraveller: row.reporting_traveller.trim(),
    mentionedTravellers: splitNames(row.mentioned_travellers), mentionedCivilizations: splitNames(row.mentioned_civilizations),
    links, images, publishedAt: row.published_at,
  };
}

/** Null for a log that is not published, as for one that does not exist. */
export function getPublishedLog(db: Db, id: string): OperationsLog | null {
  const row = db.prepare(`SELECT ${LOG_COLUMNS} FROM logs WHERE id = ? AND status = 'published'`).get(id) as LogRow | undefined;
  return row ? toLog(db, row) : null;
}

/** A page of published logs, the newest start date first, the ID breaking ties: `createdAt` of a position is that date. */
export function listPublishedLogs(db: Db, { limit, after }: { limit: number; after: PagePosition | null }):
  { items: OperationsLog[]; next: PagePosition | null; total: number } {
  const total = db.prepare("SELECT count(*) FROM logs WHERE status = 'published'").pluck().get() as number;
  const rows = db.prepare(`SELECT ${LOG_COLUMNS} FROM logs
    WHERE status = 'published' AND (@date IS NULL OR start_date < @date OR (start_date = @date AND id < @id))
    ORDER BY start_date DESC, id DESC LIMIT @take`)
    .all({ date: after?.createdAt ?? null, id: after?.id ?? null, take: limit + 1 }) as LogRow[];
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  return { items: page.map((row) => toLog(db, row)), next: rows.length > limit && last ? { createdAt: last.start_date, id: last.id } : null, total };
}

/** Every published log as the CSV needs it: as stored, with each link and image in its place, in the CSV's order. */
export function listCsvLogs(db: Db): CsvLog[] {
  const rows = db.prepare(`SELECT ${LOG_COLUMNS} FROM logs WHERE status = 'published'
    ORDER BY sort_key IS NULL, sort_key, published_at, id`).all() as LogRow[];
  const linksOf = db.prepare('SELECT position, url FROM log_links WHERE log_id = ?');
  const imagesOf = db.prepare('SELECT position, url, caption, credit FROM log_images WHERE log_id = ?');
  return rows.map((row) => {
    const links = ['', '', '', '', ''];
    for (const { position, url } of linksOf.all(row.id) as { position: number; url: string }[]) links[position - 1] = url;
    const images = [1, 2, 3].map(() => ({ url: '', caption: '', credit: '' }));
    for (const { position, ...image } of imagesOf.all(row.id) as (LogImage & { position: number })[]) images[position - 1] = image;
    return {
      startDate: row.start_date, endDate: row.end_date, significance: row.significance, region: row.region,
      system: row.system, planet: row.planet, body: row.body, mentionedTravellers: row.mentioned_travellers,
      title: row.title, galaxy: row.galaxy, eventType: row.event_type, reportingTraveller: row.reporting_traveller,
      coordinates: row.coordinates, mentionedCivilizations: row.mentioned_civilizations, links, images,
    };
  });
}

/** The log that an image is used by, and who may see it follows from. */
export interface LogOfImage { id: string; title: string; status: LogStatus; authorId: string | null }

export const getLogOfImage = (db: Db, id: string): LogOfImage | null =>
  (db.prepare('SELECT id, title, status, author_id AS authorId FROM logs WHERE id = ?').get(id) as LogOfImage | undefined) ?? null;

/** The published log that a revision wants to change, and who wrote the revision. */
export function getRevisionOfImage(db: Db, id: string): { log: LogOfImage; authorId: string | null } | null {
  const row = db.prepare('SELECT log_id AS logId, author_id AS authorId FROM log_revisions WHERE id = ?').get(id) as { logId: string; authorId: string | null } | undefined;
  const log = row && getLogOfImage(db, row.logId);
  return log ? { log, authorId: row.authorId } : null;
}

/**
 * Takes images out of the logs and the open revisions that show them, with their captions, before their uploads are
 * deleted. When somebody does that, the logs get a new version and an entry in their history.
 */
export function removeImages(db: Db, uploadIds: readonly string[], actor: ImageActor | null): void {
  assertDataWrite('removeImages()');
  const ids = JSON.stringify(uploadIds);
  const at = now();
  const logs = new Set(db.prepare('DELETE FROM log_images WHERE upload_id IN (SELECT value FROM json_each(?)) RETURNING log_id').pluck().all(ids) as string[]);
  const gone = new Set(uploadIds);
  const revisions = db.prepare("SELECT id, content FROM log_revisions WHERE status IN ('submitted', 'changes_requested')").all() as { id: string; content: string }[];
  for (const { id, content: text } of revisions) {
    const content = JSON.parse(text) as LogContent;
    const images = content.images.filter(({ url }) => !gone.has(parseUploadUrl(url)?.id ?? ''));
    if (images.length === content.images.length) continue;
    db.prepare('UPDATE log_revisions SET content = ?, version = version + 1, updated_at = ? WHERE id = ?').run(JSON.stringify({ ...content, images }), at, id);
  }
  if (!actor) return;
  for (const id of logs) {
    db.prepare('UPDATE logs SET version = version + 1, updated_at = ? WHERE id = ?').run(at, id);
    db.prepare(`INSERT INTO log_events (id, log_id, actor_type, actor_id, actor_name, action, created_at) VALUES (?, ?, ?, ?, ?, 'edited', ?)`)
      .run(randomUUID(), id, actor.actorType, actor.actorId, actor.actorName, at);
  }
}

/** For the report before a restore. */
export function contentCounts(db: Db): Record<string, number> {
  const count = (table: string) => db.prepare(`SELECT count(*) FROM ${table}`).pluck().get() as number;
  return { members: count('members'), logs: count('logs') };
}
