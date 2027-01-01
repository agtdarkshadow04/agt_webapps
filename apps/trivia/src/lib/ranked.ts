/** The rules of ranked runs. The server scores with them, and the page explains them and counts down. */
import { shuffle } from './quiz';
import type { QuestionType } from './questionTypes';

/**
 * A right answer earns `base` points and up to `speedBonus` more, which falls evenly to 0 at the time limit. Each right answer in a
 * row after the first adds `streakStep` more than the one before, up to `streakCap`.
 */
export const RANKED_SCORING = { base: 100, speedBonus: 50, streakStep: 10, streakCap: 50 } as const;

/** What an answer may take longer than its time limit, for the way through the network. */
export const GRACE_MS = 2000;
/** Members with fewer runs in a season are on the board without a rank. */
export const RANKED_AFTER_RUNS = 3;

/** How much longer than a choice each type of answer takes. */
const TIME_FACTORS: Record<QuestionType, number> = { choice: 1, true_false: 1, numeric: 1.5, short_answer: 2, fill_blank: 2, ordering: 2, matching: 2 };

export const questionLimitMs = (type: QuestionType, secondsPerQuestion: number): number => Math.round(secondsPerQuestion * TIME_FACTORS[type] * 1000);

export const isLate = (elapsedMs: number, limitMs: number): boolean => elapsedMs > limitMs + GRACE_MS;

/** The points of an answer without the bonus for a row of right ones. */
export function answerPoints(correct: boolean, elapsedMs: number, limitMs: number): number {
  if (!correct || isLate(elapsedMs, limitMs)) return 0;
  const used = Math.min(Math.max(elapsedMs, 0), limitMs) / limitMs;
  return RANKED_SCORING.base + Math.round(RANKED_SCORING.speedBonus * (1 - used));
}

/** What each answer earns for the right ones in a row before it. Null is a question that does not count, and does not break the row. */
export function rowBonuses(answers: readonly (boolean | null)[]): number[] {
  let row = 0;
  return answers.map((correct) => {
    if (correct === null) return 0;
    row = correct ? row + 1 : 0;
    return Math.min(RANKED_SCORING.streakStep * Math.max(0, row - 1), RANKED_SCORING.streakCap);
  });
}

/**
 * When the time of a run is up even if its member does nothing more: the question shown last, if any, and each one after it get their
 * limits. By then no answer can earn anything.
 */
export function runEndsAt(startedAt: string, shown: { servedAt: string; limitMs: number } | null, laterLimitsMs: readonly number[]): number {
  const limits = shown ? [shown.limitMs, ...laterLimitsMs] : laterLimitsMs;
  return limits.reduce((end, limitMs) => end + limitMs + GRACE_MS, Date.parse(shown?.servedAt ?? startedAt));
}

/** Random questions from each category in turn, so that a large one cannot fill a run, and then in random order. */
export function drawSpread<T extends { categoryId: string }>(pool: readonly T[], count: number, random: () => number = Math.random): T[] {
  const categories = new Map<string, T[]>();
  for (const question of shuffle(pool, random)) categories.set(question.categoryId, [...(categories.get(question.categoryId) ?? []), question]);
  const inTurn = shuffle([...categories.values()], random)
    .flatMap((questions, place) => questions.map((question, turn) => ({ question, place, turn })))
    .sort((a, b) => a.turn - b.turn || a.place - b.place);
  return shuffle(inTurn.slice(0, count).map(({ question }) => question), random);
}
