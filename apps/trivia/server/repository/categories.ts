import { randomUUID } from 'node:crypto';
import { uploadPath } from '@agt/core/lib/uploads';
import type { UploadExtension } from '@agt/core/lib/uploads';
import { assertDataWrite } from '@agt/core/server/dataWrite';
import type { Db } from '@agt/core/server/sqlite';
import type { CategoryInput } from '../../src/lib/questionRules';
import { sortCategories } from '../../src/lib/quiz';

export interface Category extends CategoryInput {
  id: string;
  /** How many approved questions it has: what a quiz can draw from. */
  questionCount: number;
  cover: { url: string; alt: string } | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

type CategoryRow = Omit<Category, 'cover'> & { coverId: string | null; coverExtension: UploadExtension | null; coverAlt: string };

const SELECT = `SELECT categories.id, short_name AS shortName, name, description, priority, version, categories.created_at AS createdAt,
  categories.updated_at AS updatedAt, cover_alt AS coverAlt, uploads.id AS coverId, uploads.extension AS coverExtension,
  (SELECT count(*) FROM questions WHERE category_id = categories.id AND status = 'approved') AS questionCount
  FROM categories LEFT JOIN uploads ON uploads.id = cover_image_id`;

const toCategory = ({ coverId, coverExtension, coverAlt, ...category }: CategoryRow): Category =>
  ({ ...category, cover: coverId && coverExtension ? { url: uploadPath(coverId, coverExtension), alt: coverAlt } : null });

/** Every category, in the order that players see. */
export const listCategories = (db: Db): Category[] => sortCategories((db.prepare(SELECT).all() as CategoryRow[]).map(toCategory));

export function getCategory(db: Db, id: string): Category | null {
  const row = db.prepare(`${SELECT} WHERE categories.id = ?`).get(id) as CategoryRow | undefined;
  return row ? toCategory(row) : null;
}

/** The category that a Moderator has put on the home page, if any. */
export const featuredCategoryId = (db: Db): string | null =>
  (db.prepare('SELECT id FROM categories WHERE featured = 1').get() as { id: string } | undefined)?.id ?? null;

export function insertCategory(db: Db, input: CategoryInput): Category {
  assertDataWrite('insertCategory');
  const id = randomUUID();
  db.prepare(`INSERT INTO categories (id, short_name, name, description, priority, created_at, updated_at)
    VALUES (@id, @shortName, @name, @description, @priority, @now, @now)`).run({ ...input, id, now: new Date().toISOString() });
  return getCategory(db, id)!;
}
