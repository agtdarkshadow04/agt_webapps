/**
 * The Daily Challenge: the same questions for everyone each day in UTC. They are worked out from the day and a key, not stored. A
 * visitor's answers are checked and forgotten; a member has one attempt a day, which begins with their first answer.
 */
import { createHmac } from 'node:crypto';
import { HttpError } from '@agt/core/server/http';
import type { Db } from '@agt/core/server/sqlite';
import type { AnswerCheck, Daily, DailyAnswerResult, DailyAttempt, DailyQuestion } from '../src/lib/api';
import { dailyStreak, dayOf, nextDayStart } from '../src/lib/daily';
import type { DailyStreak } from '../src/lib/daily';
import type { PlayerAnswer } from '../src/lib/questionTypes';
import { SETTINGS } from './context';
import type { AppContext } from './context';
import { DAILY_KEY_NAME, readKey } from './keys';
import { answerCheck, assertValidAnswer, publicQuestion } from './quiz';
import { getCategory } from './repository/categories';
import * as repo from './repository/daily';
import { getQuestion } from './repository/questions';
import type { Question } from './repository/questions';

export const dailyEnabled = (context: AppContext): boolean => SETTINGS.setting(context, 'daily.enabled');

function requireOpen(context: AppContext): void {
  if (!dailyEnabled(context)) throw new HttpError(403, 'daily_closed', 'The Daily Challenge is turned off.');
}

/**
 * The questions of a day, in order. Each question gets a score from the day, its ID and the key, and the lowest ones win, one from
 * each category in turn, so that a large category cannot fill the day. A question that is added later rarely changes it.
 */
export function drawDaily(context: AppContext, day: string): string[] {
  const key = readKey(context.db, DAILY_KEY_NAME);
  const categories = new Map<string, { id: string; score: string }[]>();
  for (const { id, categoryId } of repo.dailyPool(context.db)) {
    const score = createHmac('sha256', key).update(`${day}\n${id}`).digest('hex');
    categories.set(categoryId, [...(categories.get(categoryId) ?? []), { id, score }]);
  }
  const byScore = (a: { score: string }, b: { score: string }) => (a.score < b.score ? -1 : 1);
  const lists = [...categories.values()].map((questions) => questions.sort(byScore)).sort(([a], [b]) => byScore(a, b));
  return lists
    .flatMap((questions, place) => questions.map(({ id }, turn) => ({ id, place, turn })))
    .sort((a, b) => a.turn - b.turn || a.place - b.place)
    .slice(0, SETTINGS.setting(context, 'daily.questionCount'))
    .map(({ id }) => id);
}

const notInChallenge = () => new HttpError(404, 'not_found', 'The question is not part of the challenge of today.');

function approved(db: Db, id: string | null): Question | null {
  const question = id === null ? null : getQuestion(db, id);
  return question?.status === 'approved' ? question : null;
}

/** A challenge left open past midnight is over. */
function requireToday(day: string, now: Date): void {
  if (day !== dayOf(now)) throw new HttpError(409, 'daily_day_over', 'The challenge of that day is over. Start the one of today.');
}

const attemptView = (attempt: repo.DailyAttempt): DailyAttempt =>
  ({ finished: attempt.finishedAt !== null, answers: attempt.answers.map(({ status, correct }) => ({ status, correct })) });

export const memberStreak = ({ db }: AppContext, memberId: string, now = new Date()): DailyStreak => dailyStreak(repo.finishedDays(db, memberId), dayOf(now));

/** A member's own part of the challenge of today; a visitor has none. */
export function dailyProgress(context: AppContext, memberId: string | null, now = new Date()) {
  const attempt = memberId === null ? null : repo.getDailyAttempt(context.db, memberId, dayOf(now));
  return { attempt: attempt && attemptView(attempt), streak: memberId === null ? null : memberStreak(context, memberId, now) };
}

/** The challenge of today. A member who has begun gets the questions that still wait, as they were drawn then. */
export function todaysChallenge(context: AppContext, memberId: string | null, now = new Date()): Daily {
  requireOpen(context);
  const { db } = context;
  const day = dayOf(now);
  const attempt = memberId === null ? null : repo.getDailyAttempt(db, memberId, day);
  const ids = attempt ? attempt.answers.filter(({ status }) => status === 'pending').map(({ questionId }) => questionId) : drawDaily(context, day);
  const questions = ids.flatMap((id): DailyQuestion[] => {
    const question = approved(db, id);
    if (!question) return [];
    const { shortName, name } = getCategory(db, question.categoryId)!;
    return [{ ...publicQuestion(question, Math.random), category: { shortName, name } }];
  });
  return { day, nextDayAt: nextDayStart(now).toISOString(), questions, ...dailyProgress(context, memberId, now) };
}

export interface DailyAnswer { day: string; questionId: string; answer: PlayerAnswer }

/** Checks a visitor's answer. Nothing is stored. */
export function checkDailyAnswer(context: AppContext, { day, questionId, answer }: DailyAnswer, now = new Date()): AnswerCheck {
  requireOpen(context);
  requireToday(day, now);
  const id = questionId.toLowerCase();
  const question = drawDaily(context, day).includes(id) ? approved(context.db, id) : null;
  if (!question) throw notInChallenge();
  assertValidAnswer(question, answer);
  return answerCheck(question, answer);
}

/** Checks a member's answer and keeps whether it was right. The first answer to a question is final. */
export function answerDaily(context: AppContext, memberId: string, { day, questionId, answer }: DailyAnswer, now = new Date()): DailyAnswerResult & { attemptId: string } {
  requireOpen(context);
  requireToday(day, now);
  const { db } = context;
  const begun = repo.getDailyAttempt(db, memberId, day);
  const ids = begun ? begun.answers.map((entry) => entry.questionId) : drawDaily(context, day);
  const id = questionId.toLowerCase();
  const position = ids.indexOf(id);
  const status = begun?.answers[position]?.status ?? 'pending';
  if (status === 'answered') throw new HttpError(409, 'daily_answered', 'This question is answered already.');
  const question = position >= 0 && status === 'pending' ? approved(db, id) : null;
  if (!question) throw notInChallenge();
  assertValidAnswer(question, answer);
  const check = answerCheck(question, answer);
  const attemptId = begun?.id ?? repo.insertDailyAttempt(db, memberId, day, ids as string[], now);
  repo.recordDailyAnswer(db, attemptId, position, check.correct, now);
  return { attemptId, check, attempt: attemptView(repo.getDailyAttempt(db, memberId, day)!), streak: memberStreak(context, memberId, now) };
}
