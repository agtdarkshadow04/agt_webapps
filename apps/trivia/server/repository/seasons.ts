import { randomUUID } from 'node:crypto';
import { assertDataWrite } from '@agt/core/server/dataWrite';
import type { Db } from '@agt/core/server/sqlite';
import type { SeasonInput } from '../../src/lib/seasons';

export interface StoredSeason extends SeasonInput { id: string; version: number }

const SELECT = 'SELECT id, name, starts_at AS startsAt, ends_at AS endsAt, version FROM ranked_seasons';

/** Every season, the latest first. */
export const listSeasons = (db: Db) => db.prepare(`${SELECT} ORDER BY starts_at DESC, id`).all() as StoredSeason[];

export const getSeason = (db: Db, id: string) => db.prepare(`${SELECT} WHERE id = ?`).get(id) as StoredSeason | undefined;

/** The first other season that shares any time with this one. */
export const overlappingSeason = (db: Db, { startsAt, endsAt }: SeasonInput, exceptId: string | null) =>
  db.prepare(`${SELECT} WHERE starts_at < @endsAt AND ends_at > @startsAt AND id IS NOT @exceptId ORDER BY starts_at`).get({ startsAt, endsAt, exceptId }) as StoredSeason | undefined;

export function insertSeason(db: Db, season: SeasonInput): string {
  assertDataWrite('insertSeason');
  const id = randomUUID();
  db.prepare('INSERT INTO ranked_seasons (id, name, starts_at, ends_at, created_at, updated_at) VALUES (@id, @name, @startsAt, @endsAt, @now, @now)')
    .run({ ...season, id, now: new Date().toISOString() });
  return id;
}

/** Replaces a season, unless it has changed since `version`. */
export function updateSeason(db: Db, id: string, version: number, season: SeasonInput): boolean {
  assertDataWrite('updateSeason');
  return db.prepare(`UPDATE ranked_seasons SET name = @name, starts_at = @startsAt, ends_at = @endsAt, version = version + 1, updated_at = @now
    WHERE id = @id AND version = @version`).run({ ...season, id, version, now: new Date().toISOString() }).changes > 0;
}

export function deleteSeason(db: Db, id: string, version: number): boolean {
  assertDataWrite('deleteSeason');
  return db.prepare('DELETE FROM ranked_seasons WHERE id = ? AND version = ?').run(id, version).changes > 0;
}
