/** The Daily Challenge's calendar, its streaks, and its result as a text to share. A day is a date in UTC, `YYYY-MM-DD`. */
import { formatTranslation } from '@agt/core/lib/translations';
import type { DailyAttempt } from './api';

const DAY_MS = 86_400_000;

export const dayOf = (date: Date): string => date.toISOString().slice(0, 10);

/** When the day after that of `date` starts. */
export const nextDayStart = (date: Date): Date => new Date((Math.floor(date.getTime() / DAY_MS) + 1) * DAY_MS);

/** Days in a row on which a member finished the challenge. */
export interface DailyStreak {
  /** Up to today, or up to yesterday while today's can still be finished. */
  current: number;
  /** The longest ever. */
  best: number;
}

/** The streak from the days that a member finished, the oldest first and each once. */
export function dailyStreak(finishedDays: readonly string[], today: string): DailyStreak {
  let best = 0;
  let run = 0;
  let previous = NaN;
  for (const day of finishedDays) {
    const time = Date.parse(day);
    run = time - previous === DAY_MS ? run + 1 : 1;
    best = Math.max(best, run);
    previous = time;
  }
  return { current: Date.parse(today) - previous <= DAY_MS ? run : 0, best };
}

/** How a question of the day turned out. */
export type DailyOutcome = 'correct' | 'wrong' | 'left_out';

/** The questions of a member's attempt that do not wait for an answer any more. */
export const attemptOutcomes = ({ answers }: DailyAttempt): DailyOutcome[] =>
  answers.flatMap(({ status, correct }) => (status === 'pending' ? [] : [status === 'left_out' ? status : correct ? 'correct' : 'wrong']));

const SQUARES: Record<DailyOutcome, string> = { correct: '🟩', wrong: '🟥', left_out: '⬛' };

/** A square for each question, in order: it gives no question or answer away. */
export const dailyGrid = (outcomes: readonly DailyOutcome[]): string => outcomes.map((outcome) => SQUARES[outcome]).join('');

/** The right answers, and the questions that count. */
export const dailyScore = (outcomes: readonly DailyOutcome[]) => ({
  score: outcomes.filter((outcome) => outcome === 'correct').length, total: outcomes.filter((outcome) => outcome !== 'left_out').length,
});

interface ShareInput {
  t: { productName: string; dailyShareText: string; dailyShareStreak: string };
  day: string;
  outcomes: readonly DailyOutcome[];
  /** The member's current one; 0 for a visitor. */
  streak: number;
}

export function dailyShareText({ t, day, outcomes, streak }: ShareInput): string {
  const text = formatTranslation(t.dailyShareText, { product: t.productName, day, ...dailyScore(outcomes), grid: dailyGrid(outcomes) });
  return streak ? `${text} ${formatTranslation(t.dailyShareStreak, { count: streak })}` : text;
}
