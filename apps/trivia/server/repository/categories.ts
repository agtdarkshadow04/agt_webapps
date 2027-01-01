import { randomUUID } from 'node:crypto';
import { uploadPath } from '@agt/core/lib/uploads';
import type { UploadExtension } from '@agt/core/lib/uploads';
import { assertDataWrite } from '@agt/core/server/dataWrite';
import { recordImageUses } from '@agt/core/server/repository/uploads';
import type { Db } from '@agt/core/server/sqlite';
import type { CategoryInput, CategoryUse, ManagedCategory } from '../../src/lib/categories';
import type { QuestionStatus } from '../../src/lib/questionRules';
import { sortCategories } from '../../src/lib/quiz';
import { CATEGORY } from './images';

export interface Category extends CategoryInput {
  id: string;
  /** How many approved questions it has: what a quiz can draw from. */
  questionCount: number;
  cover: { url: string; alt: string } | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

type CategoryRow = Omit<Category, 'cover'> & { coverExtension: UploadExtension | null };

const SELECT = `SELECT categories.id, short_name AS shortName, name, description, priority, version, categories.created_at AS createdAt,
  categories.updated_at AS updatedAt, cover_alt AS coverAlt, uploads.id AS coverImageId, uploads.extension AS coverExtension,
  (SELECT count(*) FROM questions WHERE category_id = categories.id AND status = 'approved') AS questionCount
  FROM categories LEFT JOIN uploads ON uploads.id = cover_image_id`;

const toCategory = ({ coverExtension, ...category }: CategoryRow): Category =>
  ({ ...category, cover: category.coverImageId && coverExtension ? { url: uploadPath(category.coverImageId, coverExtension), alt: category.coverAlt } : null });

/** Every category, in the order that players see. */
export const listCategories = (db: Db): Category[] => sortCategories((db.prepare(SELECT).all() as CategoryRow[]).map(toCategory));

export function getCategory(db: Db, id: string): Category | null {
  const row = db.prepare(`${SELECT} WHERE categories.id = ?`).get(id) as CategoryRow | undefined;
  return row ? toCategory(row) : null;
}

/** The category that a Moderator has put on the home page, if any. */
export const featuredCategoryId = (db: Db): string | null =>
  (db.prepare('SELECT id FROM categories WHERE featured = 1').get() as { id: string } | undefined)?.id ?? null;

/** What the Moderators see of every category, in the order of the players, or of one. */
export function managedCategories(db: Db, id?: string): ManagedCategory[] {
  const featured = featuredCategoryId(db);
  const counts = db.prepare('SELECT category_id AS categoryId, status, count(*) AS count FROM questions GROUP BY category_id, status').all() as
    { categoryId: string; status: QuestionStatus; count: number }[];
  return listCategories(db).filter((category) => id === undefined || category.id === id)
    .map(({ cover, questionCount: _approved, createdAt: _created, updatedAt: _updated, ...category }) => ({
      ...category, coverUrl: cover?.url ?? null, featured: category.id === featured,
      questions: {
        draft: 0, pending: 0, approved: 0, rejected: 0,
        ...Object.fromEntries(counts.filter(({ categoryId }) => categoryId === category.id).map(({ status, count }) => [status, count])),
      },
    }));
}

const recordCover = (db: Db, id: string, imageId: string | null) => recordImageUses(db, { targetType: CATEGORY, targetId: id }, imageId ? [imageId] : []);

export function insertCategory(db: Db, input: CategoryInput): Category {
  assertDataWrite('insertCategory');
  const id = randomUUID();
  return db.transaction(() => {
    db.prepare(`INSERT INTO categories (id, short_name, name, description, priority, cover_image_id, cover_alt, created_at, updated_at)
      VALUES (@id, @shortName, @name, @description, @priority, @coverImageId, @coverAlt, @now, @now)`).run({ ...input, id, now: new Date().toISOString() });
    recordCover(db, id, input.coverImageId);
    return getCategory(db, id)!;
  })();
}

/** Replaces what a category says, unless it has changed since `version`. */
export function updateCategory(db: Db, id: string, version: number, input: CategoryInput): boolean {
  assertDataWrite('updateCategory');
  return db.transaction(() => {
    const { changes } = db.prepare(`UPDATE categories SET short_name = @shortName, name = @name, description = @description, priority = @priority,
        cover_image_id = @coverImageId, cover_alt = @coverAlt, version = version + 1, updated_at = @now
      WHERE id = @id AND version = @version`).run({ ...input, id, version, now: new Date().toISOString() });
    if (changes > 0) recordCover(db, id, input.coverImageId);
    return changes > 0;
  })();
}

/** Deletes a category that has no questions, unless it has changed since `version`. Saved results keep its name. */
export function deleteCategory(db: Db, id: string, version: number): boolean {
  assertDataWrite('deleteCategory');
  return db.transaction(() => {
    if (db.prepare('DELETE FROM categories WHERE id = ? AND version = ?').run(id, version).changes === 0) return false;
    recordCover(db, id, null);
    return true;
  })();
}

/** Puts one category on the home page in place of any other, or none. */
export function featureCategory(db: Db, id: string | null): void {
  assertDataWrite('featureCategory');
  db.transaction(() => {
    db.prepare('UPDATE categories SET featured = 0 WHERE featured = 1').run();
    db.prepare('UPDATE categories SET featured = 1 WHERE id = ?').run(id);
  })();
}

/**
 * Moves the questions of one category to another, whatever their status. Each gets a new version, so whoever has one open is
 * told. Returns how many moved, and how many of those have the text of a question that was there already.
 */
export function moveQuestions(db: Db, fromId: string, toId: string, memberId: string): { moved: number; sameText: number } {
  assertDataWrite('moveQuestions');
  return db.transaction(() => {
    const sameText = db.prepare(`SELECT count(*) FROM questions WHERE category_id = ? AND EXISTS
      (SELECT 1 FROM questions AS other WHERE other.category_id = ? AND other.prompt = questions.prompt COLLATE NOCASE)`).pluck().get(fromId, toId) as number;
    const { changes } = db.prepare('UPDATE questions SET category_id = ?, modified_by = ?, version = version + 1, updated_at = ? WHERE category_id = ?')
      .run(toId, memberId, new Date().toISOString(), fromId);
    return { moved: changes, sameText };
  })();
}

interface CategoryUseRow { id: string; name: string; daily: number; ranked: number; dailyQuestions: number; rankedQuestions: number }

/** Whether the Daily Challenge and ranked runs draw from each category, and how many questions each could draw: a ranked run has none with an image. */
export const categoryUses = (db: Db): CategoryUse[] =>
  (db.prepare(`SELECT id, name, daily, ranked,
      (SELECT count(*) FROM questions WHERE category_id = categories.id AND status = 'approved') AS dailyQuestions,
      (SELECT count(*) FROM questions WHERE category_id = categories.id AND status = 'approved' AND image_id IS NULL) AS rankedQuestions
    FROM categories ORDER BY priority, name COLLATE NOCASE`).all() as CategoryUseRow[])
    .map((row) => ({ ...row, daily: row.daily === 1, ranked: row.ranked === 1 }));

/** Not a change of the category itself, so its version stays. */
export function setCategoryUses(db: Db, uses: readonly Pick<CategoryUse, 'id' | 'daily' | 'ranked'>[]): void {
  assertDataWrite('setCategoryUses');
  const update = db.prepare('UPDATE categories SET daily = ?, ranked = ? WHERE id = ?');
  db.transaction(() => uses.forEach(({ id, daily, ranked }) => update.run(daily ? 1 : 0, ranked ? 1 : 0, id)))();
}
