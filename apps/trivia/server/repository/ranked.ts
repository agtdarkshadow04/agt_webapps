import { randomUUID } from 'node:crypto';
import { assertDataWrite } from '@agt/core/server/dataWrite';
import type { Db } from '@agt/core/server/sqlite';

/** Ranked runs with what became of each question, never the answer given; the seasons, the board, and the Hall of Fame. */

export type RunStatus = 'active' | 'finished' | 'forfeited';
/** `served`: shown, and waiting for the answer. `expired`: no answer in time. `left_out`: withdrawn during the run. */
export type AnswerStatus = 'pending' | 'served' | 'answered' | 'expired' | 'left_out';

export interface Run {
  id: string;
  memberId: string;
  status: RunStatus;
  questionCount: number;
  secondsPerQuestion: number;
  score: number;
  correctCount: number;
  countedCount: number;
  answerMsTotal: number;
  answeredCount: number;
  startedAt: string;
  finishedAt: string | null;
}

export interface RunAnswer {
  position: number;
  /** Null once the question is deleted. */
  questionId: string | null;
  status: AnswerStatus;
  servedAt: string | null;
  /** Null until it is shown. */
  limitMs: number | null;
  answeredAt: string | null;
  correct: boolean;
  points: number;
}

const RUN = `SELECT id, member_id AS memberId, status, question_count AS questionCount, seconds_per_question AS secondsPerQuestion, score,
  correct_count AS correctCount, counted_count AS countedCount, answer_ms_total AS answerMsTotal, answered_count AS answeredCount,
  started_at AS startedAt, finished_at AS finishedAt FROM ranked_runs`;

/** What a run draws from: approved questions of the categories that Ranked mode includes. An image would load against the clock. */
export const rankedPool = (db: Db) => db.prepare(`SELECT questions.id, category_id AS categoryId FROM questions
  JOIN categories ON categories.id = category_id WHERE status = 'approved' AND image_id IS NULL AND ranked = 1 ORDER BY questions.id`).all() as { id: string; categoryId: string }[];

/** The questions that a member saw in ranked runs since `since`. */
export const questionsSeenSince = (db: Db, memberId: string, since: string): Set<string> => new Set(db.prepare(`SELECT question_id FROM ranked_answers
  JOIN ranked_runs ON ranked_runs.id = run_id WHERE member_id = ? AND served_at >= ? AND question_id IS NOT NULL`).pluck().all(memberId, since) as string[]);

export const getRun = (db: Db, id: string) => (db.prepare(`${RUN} WHERE id = ?`).get(id) ?? null) as Run | null;
export const activeRun = (db: Db, memberId: string) => (db.prepare(`${RUN} WHERE member_id = ? AND status = 'active'`).get(memberId) ?? null) as Run | null;
export const activeRuns = (db: Db) => db.prepare(`${RUN} WHERE status = 'active' ORDER BY started_at, id`).all() as Run[];

export function runAnswers(db: Db, runId: string): RunAnswer[] {
  const rows = db.prepare(`SELECT position, question_id AS questionId, status, served_at AS servedAt, limit_ms AS limitMs, answered_at AS answeredAt, correct, points
    FROM ranked_answers WHERE run_id = ? ORDER BY position`).all(runId) as (Omit<RunAnswer, 'correct'> & { correct: number })[];
  return rows.map((row) => ({ ...row, correct: row.correct === 1 }));
}

export function insertRun(db: Db, run: { memberId: string; secondsPerQuestion: number; questions: readonly { id: string; categoryId: string }[] }, now: Date): Run {
  assertDataWrite('insertRun');
  const id = randomUUID();
  const at = now.toISOString();
  db.transaction(() => {
    db.prepare(`INSERT INTO ranked_runs (id, member_id, status, question_count, seconds_per_question, started_at, created_at, updated_at)
      VALUES (?, ?, 'active', ?, ?, ?, ?, ?)`).run(id, run.memberId, run.questions.length, run.secondsPerQuestion, at, at, at);
    const answer = db.prepare(`INSERT INTO ranked_answers (run_id, position, question_id, category_id, status, created_at, updated_at) VALUES (?, ?, ?, ?, 'pending', ?, ?)`);
    run.questions.forEach((question, position) => answer.run(id, position, question.id, question.categoryId, at, at));
  })();
  return getRun(db, id)!;
}

/** Shows a question: its time begins. */
export function serveQuestion(db: Db, runId: string, position: number, limitMs: number, now: Date): void {
  assertDataWrite('serveQuestion');
  const at = now.toISOString();
  db.prepare(`UPDATE ranked_answers SET status = 'served', served_at = ?, limit_ms = ?, updated_at = ? WHERE run_id = ? AND position = ? AND status = 'pending'`)
    .run(at, limitMs, at, runId, position);
}

export type Outcome = { status: 'expired' | 'left_out' } | { status: 'answered'; correct: boolean; points: number };

export function closeQuestion(db: Db, runId: string, position: number, outcome: Outcome, now: Date): void {
  assertDataWrite('closeQuestion');
  const at = now.toISOString();
  const { correct, points, answeredAt } = outcome.status === 'answered' ? { ...outcome, answeredAt: at } : { correct: false, points: 0, answeredAt: null };
  db.prepare(`UPDATE ranked_answers SET status = ?, answered_at = ?, correct = ?, points = ?, updated_at = ?
    WHERE run_id = ? AND position = ? AND status IN ('pending', 'served')`).run(outcome.status, answeredAt, correct ? 1 : 0, points, at, runId, position);
}

export interface RunTotals extends Pick<Run, 'correctCount' | 'countedCount' | 'answerMsTotal' | 'answeredCount'> {
  /** The points of each question, with its bonus. */
  points: readonly number[];
}

export function endRun(db: Db, runId: string, status: 'finished' | 'forfeited', { points, ...totals }: RunTotals, now: Date): void {
  assertDataWrite('endRun');
  const at = now.toISOString();
  db.transaction(() => {
    const update = db.prepare('UPDATE ranked_answers SET points = ?, updated_at = ? WHERE run_id = ? AND position = ?');
    points.forEach((value, position) => update.run(value, at, runId, position));
    db.prepare(`UPDATE ranked_runs SET status = @status, score = @score, correct_count = @correctCount, counted_count = @countedCount,
      answer_ms_total = @answerMsTotal, answered_count = @answeredCount, finished_at = @at, updated_at = @at WHERE id = @runId AND status = 'active'`)
      .run({ ...totals, status, score: points.reduce((sum, value) => sum + value, 0), at, runId });
  })();
}

export interface Season { id: string; name: string; startsAt: string; /** The first moment after it. */ endsAt: string }

const SEASON = 'SELECT id, name, starts_at AS startsAt, ends_at AS endsAt FROM ranked_seasons';

/** A season, or the time between two: a run counts in the one in which it ended. */
export interface Period { season: Season | null; /** Null: since the first run. */ startsAt: string | null; /** Null: no season is planned. */ endsAt: string | null }

export function periodAt(db: Db, at: string): Period {
  const season = db.prepare(`${SEASON} WHERE starts_at <= @at AND ends_at > @at`).get({ at }) as Season | undefined;
  if (season) return { season, startsAt: season.startsAt, endsAt: season.endsAt };
  const between = db.prepare(`SELECT (SELECT max(ends_at) FROM ranked_seasons WHERE ends_at <= @at) AS startsAt,
    (SELECT min(starts_at) FROM ranked_seasons WHERE starts_at > @at) AS endsAt`).get({ at }) as Omit<Period, 'season'>;
  return { season: null, ...between };
}

const IN_PERIOD = `status <> 'active' AND finished_at >= coalesce(@startsAt, '') AND finished_at < coalesce(@endsAt, '~')`;
const bounds = ({ startsAt, endsAt }: Omit<Period, 'season'>) => ({ startsAt, endsAt });
const ALL_TIME = { startsAt: null, endsAt: null };

/** A member's runs that have ended, the latest first. */
export const endedRuns = (db: Db, memberId: string, limit: number, period: Omit<Period, 'season'> = ALL_TIME) =>
  db.prepare(`${RUN} WHERE member_id = @memberId AND ${IN_PERIOD} ORDER BY finished_at DESC, id DESC LIMIT @limit`).all({ memberId, limit, ...bounds(period) }) as Run[];

export const countEndedRuns = (db: Db, memberId: string, period: Period) =>
  db.prepare(`SELECT count(*) FROM ranked_runs WHERE member_id = @memberId AND ${IN_PERIOD}`).pluck().get({ memberId, ...bounds(period) }) as number;

export interface BoardRow {
  memberId: string;
  displayName: string;
  /** The average score of their latest `ratingRuns` runs, not rounded. */
  rating: number;
  /** All of them. */
  runs: number;
  correct: number;
  counted: number;
  /** When the latest of them ended. */
  ratedAt: string;
}

/** Active members who chose to be on the board and have ended a run in the period. */
export const boardRows = (db: Db, ratingRuns: number, period: Omit<Period, 'season'>) => db.prepare(`WITH ended AS (
    SELECT member_id, score, correct_count, counted_count, finished_at, count(*) OVER (PARTITION BY member_id) AS runs,
      row_number() OVER (PARTITION BY member_id ORDER BY finished_at DESC, id DESC) AS place
    FROM ranked_runs WHERE ${IN_PERIOD})
  SELECT members.id AS memberId, display_name AS displayName, avg(score) AS rating, max(runs) AS runs,
    sum(correct_count) AS correct, sum(counted_count) AS counted, max(finished_at) AS ratedAt
  FROM ended JOIN members ON members.id = ended.member_id JOIN member_preferences ON member_preferences.member_id = members.id
  WHERE place <= @ratingRuns AND is_active = 1 AND leaderboard_opt_in = 1 GROUP BY members.id`).all({ ratingRuns, ...bounds(period) }) as BoardRow[];

export const isOnBoard = (db: Db, memberId: string): boolean =>
  db.prepare('SELECT leaderboard_opt_in FROM member_preferences WHERE member_id = ?').pluck().get(memberId) === 1;

export function setOnBoard(db: Db, memberId: string, onBoard: boolean, now = new Date()): void {
  assertDataWrite('setOnBoard');
  db.prepare(`INSERT INTO member_preferences (member_id, leaderboard_opt_in, created_at, updated_at) VALUES (@memberId, @value, @at, @at)
    ON CONFLICT (member_id) DO UPDATE SET leaderboard_opt_in = @value, updated_at = @at`).run({ memberId, value: onBoard ? 1 : 0, at: now.toISOString() });
}

/** Seasons that have ended, and whose best places are not kept yet. */
export const seasonsToClose = (db: Db, now: Date) => db.prepare(`${SEASON} WHERE finalized_at IS NULL AND ends_at <= ? ORDER BY ends_at, id`).all(now.toISOString()) as Season[];

export interface HallEntry { memberId: string; rating: number; runs: number; accuracy: number }

/** Keeps the best places of a season, the first one first. */
export function closeSeason(db: Db, seasonId: string, entries: readonly HallEntry[], now: Date): void {
  assertDataWrite('closeSeason');
  const at = now.toISOString();
  db.transaction(() => {
    db.prepare('UPDATE ranked_seasons SET finalized_at = ? WHERE id = ?').run(at, seasonId);
    const insert = db.prepare(`INSERT INTO ranked_hall_of_fame (season_id, place, member_id, rating, runs, accuracy, created_at, updated_at)
      VALUES (@seasonId, @place, @memberId, @rating, @runs, @accuracy, @at, @at)`);
    entries.forEach((entry, index) => insert.run({ ...entry, seasonId, place: index + 1, at }));
  })();
}

export const closedSeasons = (db: Db) => db.prepare(`${SEASON} WHERE finalized_at IS NOT NULL ORDER BY starts_at DESC, id`).all() as Season[];

export interface HallRow { seasonId: string; rank: number; displayName: string; rating: number; runs: number; accuracy: number }

/** The places kept, without those of members who are not on the board any more. */
export const hallRows = (db: Db) => db.prepare(`SELECT season_id AS seasonId, place AS rank, display_name AS displayName, rating, runs, accuracy
  FROM ranked_hall_of_fame JOIN members ON members.id = ranked_hall_of_fame.member_id JOIN member_preferences ON member_preferences.member_id = members.id
  WHERE is_active = 1 AND leaderboard_opt_in = 1 ORDER BY season_id, place`).all() as HallRow[];
