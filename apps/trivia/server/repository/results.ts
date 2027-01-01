import { randomUUID } from 'node:crypto';
import { assertDataWrite } from '@agt/core/server/dataWrite';
import type { PagePosition } from '@agt/core/server/cursor';
import type { Db } from '@agt/core/server/sqlite';
import type { QuizLength } from '../../src/lib/api';

/** The quizzes that members finished: the score, and whether each answer was right, never the answer itself. */

export interface StoredResult {
  id: string;
  /** Null once the category is deleted. */
  categoryId: string | null;
  /** As it was when the quiz was played. */
  categoryName: string;
  length: QuizLength;
  score: number;
  total: number;
  finishedAt: string;
}

const SELECT = `SELECT id, category_id AS categoryId, category_name AS categoryName, length, score, total, finished_at AS finishedAt FROM quiz_results`;

/** The result of a drawn quiz, and whose it is. */
export const resultOfAttempt = (db: Db, attemptId: string) =>
  db.prepare(`${SELECT.replace('SELECT', 'SELECT member_id AS memberId,')} WHERE attempt_id = ?`).get(attemptId) as (StoredResult & { memberId: string }) | undefined;

export interface NewResult {
  memberId: string;
  category: { id: string; name: string };
  length: QuizLength;
  attemptId: string;
  /** In the order that they were played. */
  answers: readonly { questionId: string; correct: boolean }[];
}

export function insertResult(db: Db, { memberId, category, length, attemptId, answers }: NewResult, now = new Date()): StoredResult {
  assertDataWrite('insertResult');
  const at = now.toISOString();
  const result: StoredResult = {
    id: randomUUID(), categoryId: category.id, categoryName: category.name, length, score: answers.filter(({ correct }) => correct).length, total: answers.length, finishedAt: at,
  };
  db.transaction(() => {
    db.prepare(`INSERT INTO quiz_results (id, member_id, category_id, category_name, length, score, total, attempt_id, finished_at, created_at, updated_at)
      VALUES (@id, @memberId, @categoryId, @categoryName, @length, @score, @total, @attemptId, @at, @at, @at)`).run({ ...result, memberId, attemptId, at });
    const answer = db.prepare('INSERT INTO quiz_result_answers (result_id, position, question_id, correct, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)');
    answers.forEach(({ questionId, correct }, position) => answer.run(result.id, position, questionId, correct ? 1 : 0, at, at));
  })();
  return result;
}

/** A member's results, the newest first, and one more than `limit` if there are more. */
export const listResults = (db: Db, memberId: string, categoryId: string | null, after: PagePosition | null, limit: number): StoredResult[] =>
  db.prepare(`${SELECT} WHERE member_id = @memberId AND (@categoryId IS NULL OR category_id = @categoryId)
    AND (@at IS NULL OR (finished_at, id) < (@at, @id)) ORDER BY finished_at DESC, id DESC LIMIT @limit`)
    .all({ memberId, categoryId, at: after?.createdAt ?? null, id: after?.id ?? null, limit: limit + 1 }) as StoredResult[];

export interface CategoryScores {
  categoryId: string;
  shortName: string;
  categoryName: string;
  plays: number;
  /** Exact percentages. */
  best: number;
  average: number;
  lastPlayedAt: string;
}

/** What a member scored in each category that still exists, the one played last first. */
export const categoryScores = (db: Db, memberId: string): CategoryScores[] =>
  db.prepare(`SELECT category_id AS categoryId, short_name AS shortName, name AS categoryName, count(*) AS plays,
    max(100.0 * score / total) AS best, avg(100.0 * score / total) AS average, max(finished_at) AS lastPlayedAt
    FROM quiz_results JOIN categories ON categories.id = category_id WHERE member_id = ? GROUP BY category_id ORDER BY lastPlayedAt DESC, category_id`).all(memberId) as CategoryScores[];

/** A member's latest `limit` scores in each category, the oldest of them first. */
export const recentScores = (db: Db, memberId: string, limit: number) =>
  db.prepare(`SELECT categoryId, score, total FROM (SELECT category_id AS categoryId, score, total, finished_at, id,
      row_number() OVER (PARTITION BY category_id ORDER BY finished_at DESC, id DESC) AS place
      FROM quiz_results WHERE member_id = ? AND category_id IS NOT NULL)
    WHERE place <= ? ORDER BY finished_at, id`).all(memberId, limit) as { categoryId: string; score: number; total: number }[];

/** Deletes a member's results, and returns how many they were. */
export function deleteResults(db: Db, memberId: string): number {
  assertDataWrite('deleteResults');
  return db.prepare('DELETE FROM quiz_results WHERE member_id = ?').run(memberId).changes;
}
