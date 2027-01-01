import { randomUUID } from 'node:crypto';
import { assertDataWrite } from '@agt/core/server/dataWrite';
import type { Db } from '@agt/core/server/sqlite';
import type { DailyAnswerStatus } from '../../src/lib/api';

/** The Daily Challenge: what it draws from, and the members' attempts with whether each answer was right, never the answer itself. */

/** The approved questions of the categories that it includes. */
export const dailyPool = (db: Db) => db.prepare(`SELECT questions.id, category_id AS categoryId FROM questions
  JOIN categories ON categories.id = category_id WHERE status = 'approved' AND daily = 1 ORDER BY questions.id`).all() as { id: string; categoryId: string }[];

export interface DailyAttempt {
  id: string;
  correctCount: number;
  countedCount: number;
  finishedAt: string | null;
  /** In the order of the day. The question is null once it is deleted. */
  answers: { questionId: string | null; status: DailyAnswerStatus; correct: boolean }[];
}

/** A member's attempt at the challenge of `day`, if they have begun it. */
export function getDailyAttempt(db: Db, memberId: string, day: string): DailyAttempt | null {
  const attempt = db.prepare(`SELECT id, correct_count AS correctCount, counted_count AS countedCount, finished_at AS finishedAt
    FROM daily_attempts WHERE member_id = ? AND day = ?`).get(memberId, day) as Omit<DailyAttempt, 'answers'> | undefined;
  if (!attempt) return null;
  const answers = db.prepare('SELECT question_id AS questionId, status, correct FROM daily_answers WHERE attempt_id = ? ORDER BY position')
    .all(attempt.id) as { questionId: string | null; status: DailyAnswerStatus; correct: number }[];
  return { ...attempt, answers: answers.map((answer) => ({ ...answer, correct: answer.correct === 1 })) };
}

/** Begins a member's attempt with the day's questions, none of them answered yet. */
export function insertDailyAttempt(db: Db, memberId: string, day: string, questionIds: readonly string[], now: Date): string {
  assertDataWrite('insertDailyAttempt');
  const id = randomUUID();
  const at = now.toISOString();
  db.transaction(() => {
    db.prepare('INSERT INTO daily_attempts (id, member_id, day, question_count, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, memberId, day, questionIds.length, at, at);
    const answer = db.prepare(`INSERT INTO daily_answers (attempt_id, position, question_id, status, created_at, updated_at) VALUES (?, ?, ?, 'pending', ?, ?)`);
    questionIds.forEach((questionId, position) => answer.run(id, position, questionId, at, at));
  })();
  return id;
}

/** Counts an attempt's answers. It is finished once no question waits. */
function settleAttempt(db: Db, attemptId: string, at: string): void {
  db.prepare(`UPDATE daily_attempts SET updated_at = @at,
    correct_count = (SELECT count(*) FROM daily_answers WHERE attempt_id = @attemptId AND correct = 1),
    counted_count = (SELECT count(*) FROM daily_answers WHERE attempt_id = @attemptId AND status = 'answered'),
    finished_at = CASE WHEN EXISTS (SELECT 1 FROM daily_answers WHERE attempt_id = @attemptId AND status = 'pending') THEN NULL ELSE @at END
    WHERE id = @attemptId`).run({ at, attemptId });
}

/** Keeps whether the answer at `position` was right. */
export function recordDailyAnswer(db: Db, attemptId: string, position: number, correct: boolean, now: Date): void {
  assertDataWrite('recordDailyAnswer');
  const at = now.toISOString();
  db.transaction(() => {
    db.prepare(`UPDATE daily_answers SET status = 'answered', correct = ?, answered_at = ?, updated_at = ?
      WHERE attempt_id = ? AND position = ? AND status = 'pending'`).run(correct ? 1 : 0, at, at, attemptId, position);
    settleAttempt(db, attemptId, at);
  })();
}

/** A question that is withdrawn or deleted no longer counts for those who have begun the challenge of `day` but not answered it. */
export function leaveOutQuestion(db: Db, questionId: string, day: string, now: Date): void {
  assertDataWrite('leaveOutQuestion');
  const at = now.toISOString();
  db.transaction(() => {
    const attempts = db.prepare(`UPDATE daily_answers SET status = 'left_out', updated_at = @at
      WHERE question_id = @questionId AND status = 'pending' AND attempt_id IN (SELECT id FROM daily_attempts WHERE day = @day)
      RETURNING attempt_id`).pluck().all({ at, questionId, day }) as string[];
    for (const attempt of attempts) settleAttempt(db, attempt, at);
  })();
}

/** The days on which a member finished the challenge, the oldest first. */
export const finishedDays = (db: Db, memberId: string): string[] =>
  db.prepare('SELECT day FROM daily_attempts WHERE member_id = ? AND finished_at IS NOT NULL ORDER BY day').pluck().all(memberId) as string[];
