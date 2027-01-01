/** The images of categories and questions, and the counts of the report before a restore. */
import { assertDataWrite } from '@agt/core/server/dataWrite';
import type { Db } from '@agt/core/server/sqlite';

/** What an image belongs to. */
export const CATEGORY = 'category';
export const QUESTION = 'question';

/** Takes deleted images from the categories and questions that show them. */
export function removeImages(db: Db, uploadIds: readonly string[]): void {
  assertDataWrite('removeImages');
  const values = [new Date().toISOString(), JSON.stringify(uploadIds)];
  db.prepare(`UPDATE categories SET cover_image_id = NULL, cover_alt = '', version = version + 1, updated_at = ?
    WHERE cover_image_id IN (SELECT value FROM json_each(?))`).run(...values);
  db.prepare(`UPDATE questions SET image_id = NULL, image_alt = '', version = version + 1, updated_at = ?
    WHERE image_id IN (SELECT value FROM json_each(?))`).run(...values);
}

export function contentCounts(db: Db): Record<string, number> {
  const count = (table: string) => (db.prepare(`SELECT count(*) AS count FROM ${table}`).get() as { count: number }).count;
  return { members: count('members'), categories: count('categories'), questions: count('questions'), results: count('quiz_results') };
}
