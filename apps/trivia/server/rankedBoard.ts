/**
 * Ranked mode's ratings, board, seasons and Hall of Fame. A rating is the average score of a member's latest runs in a season, or
 * between two. The board names only members who chose to be on it, and only by their display names.
 */
import { HttpError } from '@agt/core/server/http';
import type { BoardEntry, MyRanked, Ranked } from '../src/lib/api';
import { displayPercent } from '../src/lib/quiz';
import { RANKED_AFTER_RUNS } from '../src/lib/ranked';
import { SETTINGS } from './context';
import type { AppContext } from './context';
import * as repo from './repository/ranked';

/** How many of their latest runs a member sees. */
const HISTORY = 20;

export const rankedEnabled = (context: AppContext): boolean => SETTINGS.setting(context, 'ranked.enabled');

export function requireRanked(context: AppContext): void {
  if (!rankedEnabled(context)) throw new HttpError(403, 'ranked_closed', 'Ranked mode is turned off.');
}

const accuracy = (correct: number, counted: number): number => (counted ? displayPercent((100 * correct) / counted) : 0);

/** The best first: by rating, then accuracy, then who got there first. */
function standings(context: AppContext, period: Omit<repo.Period, 'season'>) {
  const rows = repo.boardRows(context.db, SETTINGS.setting(context, 'ranked.ratingRuns'), period)
    .map(({ correct, counted, ...row }) => ({ ...row, accuracy: accuracy(correct, counted) }))
    .sort((a, b) => b.rating - a.rating || b.accuracy - a.accuracy || a.ratedAt.localeCompare(b.ratedAt) || a.memberId.localeCompare(b.memberId));
  return { ranked: rows.filter(({ runs }) => runs >= RANKED_AFTER_RUNS), provisional: rows.filter(({ runs }) => runs < RANKED_AFTER_RUNS).sort((a, b) => b.runs - a.runs) };
}
type Standing = ReturnType<typeof standings>['ranked'][number];
const entry = ({ displayName, rating, runs, accuracy: right }: Standing) => ({ displayName, rating: Math.round(rating), runs, accuracy: right });

/** The best of the season, or of the time between two. */
export const topOfBoard = (context: AppContext, count: number, now: Date): BoardEntry[] =>
  standings(context, repo.periodAt(context.db, now.toISOString())).ranked.slice(0, count).map((row, index) => ({ rank: index + 1, ...entry(row) }));

/** A member's average score in a period, over their latest runs; null without any. */
export function rating(context: AppContext, memberId: string, period: repo.Period, without: string | null = null): number | null {
  const ratingRuns = SETTINGS.setting(context, 'ranked.ratingRuns');
  const runs = repo.endedRuns(context.db, memberId, ratingRuns + 1, period).filter(({ id }) => id !== without).slice(0, ratingRuns);
  return runs.length ? Math.round(runs.reduce((sum, { score }) => sum + score, 0) / runs.length) : null;
}

/** A member's own numbers, whether they are on the board or not. */
export function myRanked(context: AppContext, memberId: string, now = new Date()): MyRanked {
  const { db } = context;
  const period = repo.periodAt(db, now.toISOString());
  const latest = repo.endedRuns(db, memberId, SETTINGS.setting(context, 'ranked.ratingRuns'), period);
  const sum = (key: 'correctCount' | 'countedCount') => latest.reduce((total, run) => total + run[key], 0);
  const place = standings(context, period).ranked.findIndex((row) => row.memberId === memberId);
  return {
    season: period.season?.name ?? null,
    rating: rating(context, memberId, period),
    rank: place < 0 ? null : place + 1,
    runs: repo.countEndedRuns(db, memberId, period),
    accuracy: latest.length ? accuracy(sum('correctCount'), sum('countedCount')) : null,
    activeRunId: repo.activeRun(db, memberId)?.id ?? null,
    onBoard: repo.isOnBoard(db, memberId),
    history: repo.endedRuns(db, memberId, HISTORY).map(({ id, status, score, correctCount, countedCount, finishedAt }) =>
      ({ id, forfeited: status === 'forfeited', score, correctCount, countedCount, finishedAt: finishedAt! })),
  };
}

/** The Ranked page: the rules, the board, the Hall of Fame, and a member's own numbers. */
export function rankedPage(context: AppContext, memberId: string | null, now = new Date()): Ranked {
  requireRanked(context);
  const { db } = context;
  const period = repo.periodAt(db, now.toISOString());
  const { ranked, provisional } = standings(context, period);
  const size = SETTINGS.setting(context, 'ranked.boardSize');
  const hall = repo.hallRows(db);
  return {
    questionsPerRun: SETTINGS.setting(context, 'ranked.questionsPerRun'),
    secondsPerQuestion: SETTINGS.setting(context, 'ranked.secondsPerQuestion'),
    ratingRuns: SETTINGS.setting(context, 'ranked.ratingRuns'),
    period: { season: period.season?.name ?? null, startsAt: period.startsAt, endsAt: period.endsAt },
    board: ranked.slice(0, size).map((row, index) => ({ rank: index + 1, ...entry(row) })),
    provisional: provisional.slice(0, size).map(entry),
    hallOfFame: repo.closedSeasons(db).map((season) => ({
      ...season, entries: hall.filter(({ seasonId }) => seasonId === season.id).map(({ seasonId: _season, ...place }) => place),
    })),
    mine: memberId === null ? null : myRanked(context, memberId, now),
  };
}

/** Keeps the best places of each season that has ended, as its board was then. Returns the seasons. */
export function closeEndedSeasons(context: AppContext, now = new Date()): repo.Season[] {
  const size = SETTINGS.setting(context, 'ranked.hallOfFameSize');
  const ended = repo.seasonsToClose(context.db, now);
  for (const season of ended) {
    const best = standings(context, season).ranked.slice(0, size);
    repo.closeSeason(context.db, season.id, best.map((row) => ({ memberId: row.memberId, rating: Math.round(row.rating), runs: row.runs, accuracy: row.accuracy })), now);
  }
  return ended;
}
