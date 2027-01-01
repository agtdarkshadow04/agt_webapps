/**
 * Ranked runs. The server draws the questions, shows one at a time, keeps the time by its own clock, and grades. Whether an answer
 * was right is never said, only how many were once the run has ended. Every run counts, also one that its member left.
 */
import { isUuidV4 } from '@agt/core/lib/validation';
import { HttpError } from '@agt/core/server/http';
import type { FastifyBaseLogger, FastifyInstance } from 'fastify';
import type { RankedStep, RankedTotals } from '../src/lib/api';
import { gradeAnswer } from '../src/lib/grading';
import type { PlayerAnswer } from '../src/lib/questionTypes';
import { answerPoints, drawSpread, isLate, questionLimitMs, rowBonuses, runEndsAt } from '../src/lib/ranked';
import { SETTINGS } from './context';
import type { AppContext } from './context';
import { assertValidAnswer, playableQuestion } from './quiz';
import { closeEndedSeasons, rating, requireRanked } from './rankedBoard';
import { getQuestion } from './repository/questions';
import type { Question } from './repository/questions';
import * as repo from './repository/ranked';

const DAY_MS = 86_400_000;
const isOpen = ({ status }: repo.RunAnswer) => status === 'pending' || status === 'served';

/** The question of an answer that waits, or null when it was withdrawn. One that got an image before it was shown is left out too. */
function questionOf({ db }: AppContext, { questionId, status }: repo.RunAnswer): Question | null {
  const question = questionId === null ? null : getQuestion(db, questionId);
  return question?.status === 'approved' && !(status === 'pending' && question.image) ? question : null;
}

/** A question that was shown before its limit was stored has the one of a choice. */
const limitOf = (run: repo.Run, answer: repo.RunAnswer) => answer.limitMs ?? run.secondsPerQuestion * 1000;

/** Questions that still wait expire, and the run gets its totals. */
function endRun({ db }: AppContext, run: repo.Run, status: 'finished' | 'forfeited', now: Date): void {
  for (const { position } of repo.runAnswers(db, run.id).filter(isOpen)) repo.closeQuestion(db, run.id, position, { status: 'expired' }, now);
  const answers = repo.runAnswers(db, run.id);
  const answered = answers.filter((answer) => answer.status === 'answered');
  const bonuses = rowBonuses(answers.map((answer) => (answer.status === 'left_out' ? null : answer.correct)));
  repo.endRun(db, run.id, status, {
    points: answers.map(({ points }, index) => points + bonuses[index]),
    correctCount: answers.filter(({ correct }) => correct).length,
    countedCount: answers.filter((answer) => answer.status !== 'left_out').length,
    answerMsTotal: answered.reduce((sum, { servedAt, answeredAt }) => sum + Date.parse(answeredAt!) - Date.parse(servedAt!), 0),
    answeredCount: answered.length,
  }, now);
}

/** The time is up for the question shown last and for all that follow: the member left. */
function timeIsUp(context: AppContext, run: repo.Run, now: Date): boolean {
  const answers = repo.runAnswers(context.db, run.id);
  const shown = answers.findLast(({ servedAt }) => servedAt !== null);
  const later = answers.filter(({ status }) => status === 'pending').flatMap((answer) => {
    const question = questionOf(context, answer);
    return question ? [questionLimitMs(question.type, run.secondsPerQuestion)] : [];
  });
  return now.getTime() > runEndsAt(run.startedAt, shown ? { servedAt: shown.servedAt!, limitMs: limitOf(run, shown) } : null, later);
}

/** Ends the runs that their members left, so that leaving does not save a rating. Returns how many. */
export function endLeftRuns(context: AppContext, now = new Date()): number {
  const left = repo.activeRuns(context.db).filter((run) => timeIsUp(context, run, now));
  for (const run of left) endRun(context, run, 'finished', now);
  return left.length;
}

/** Another member's run is not found. */
function ownRun({ db }: AppContext, memberId: string, runId: string): repo.Run {
  const run = isUuidV4(runId) ? repo.getRun(db, runId.toLowerCase()) : null;
  if (run?.memberId !== memberId) throw new HttpError(404, 'not_found', 'There is no such ranked run.');
  return run;
}

/** Of a run that has ended, with the member's rating in the season in which it ended. */
function totals(context: AppContext, runId: string): RankedTotals {
  const run = repo.getRun(context.db, runId)!;
  const period = repo.periodAt(context.db, run.finishedAt!);
  const after = rating(context, run.memberId, period)!;
  const before = rating(context, run.memberId, period, run.id);
  return {
    score: run.score, correctCount: run.correctCount, countedCount: run.countedCount,
    averageMs: run.answeredCount ? Math.round(run.answerMsTotal / run.answeredCount) : null,
    rating: after, ratingChange: before === null ? null : after - before,
  };
}

/** Draws a run. One that the member still has open ends, and counts. */
export function startRun(context: AppContext, memberId: string, now = new Date(), random: () => number = Math.random): repo.Run {
  requireRanked(context);
  const { db } = context;
  const count = SETTINGS.setting(context, 'ranked.questionsPerRun');
  const cooldownDays = SETTINGS.setting(context, 'ranked.cooldownDays');
  const pool = repo.rankedPool(db);
  if (pool.length < count) throw new HttpError(409, 'ranked_too_few', 'The categories of Ranked mode have too few questions.');
  const seen = cooldownDays ? repo.questionsSeenSince(db, memberId, new Date(now.getTime() - cooldownDays * DAY_MS).toISOString()) : new Set<string>();
  const fresh = pool.filter(({ id }) => !seen.has(id));
  if (fresh.length < count) throw new HttpError(409, 'ranked_cooldown', 'The member has seen most of the ranked questions recently.');
  const open = repo.activeRun(db, memberId);
  if (open) endRun(context, open, 'forfeited', now);
  return repo.insertRun(db, { memberId, secondsPerQuestion: SETTINGS.setting(context, 'ranked.secondsPerQuestion'), questions: drawSpread(fresh, count, random) }, now);
}

/** The question to answer now, whose time begins when it is shown first, or the totals once there is none. */
export function nextStep(context: AppContext, memberId: string, runId: string, now = new Date()): RankedStep {
  requireRanked(context);
  const { db } = context;
  const run = ownRun(context, memberId, runId);
  const ended = (): RankedStep => ({ question: null, totals: totals(context, run.id) });
  if (run.status !== 'active') return ended();
  if (!timeIsUp(context, run, now)) {
    for (const answer of repo.runAnswers(db, run.id).filter(isOpen)) {
      const { position, status } = answer;
      const question = questionOf(context, answer);
      const shown = status === 'served';
      const limitMs = shown || !question ? limitOf(run, answer) : questionLimitMs(question.type, run.secondsPerQuestion);
      const elapsed = shown ? now.getTime() - Date.parse(answer.servedAt!) : 0;
      if (!question || isLate(elapsed, limitMs)) {
        repo.closeQuestion(db, run.id, position, { status: question ? 'expired' : 'left_out' }, now);
        continue;
      }
      if (!shown) repo.serveQuestion(db, run.id, position, limitMs, now);
      const { image: _image, ...playable } = playableQuestion(question, Math.random);
      return { question: { ...playable, position, questionCount: run.questionCount, limitMs, remainingMs: Math.max(0, limitMs - elapsed) }, totals: null };
    }
  }
  endRun(context, run, 'finished', now);
  return ended();
}

/** Takes the first answer to the question that is shown. Says whether it was in time, not whether it was right. */
export function answerRanked(context: AppContext, memberId: string, runId: string, position: number, answer: PlayerAnswer, now = new Date()): { late: boolean } {
  requireRanked(context);
  const { db } = context;
  const run = ownRun(context, memberId, runId);
  const current = repo.runAnswers(db, run.id).find(isOpen);
  if (current?.status !== 'served' || current.position !== position) throw new HttpError(409, 'question_not_current', 'This question is not the one that is shown.');
  const question = questionOf(context, current);
  let late = false;
  if (!question) repo.closeQuestion(db, run.id, position, { status: 'left_out' }, now);
  else {
    assertValidAnswer(question, answer, true);
    const limitMs = limitOf(run, current);
    const elapsed = now.getTime() - Date.parse(current.servedAt!);
    late = isLate(elapsed, limitMs);
    const correct = gradeAnswer(question, answer);
    repo.closeQuestion(db, run.id, position, late ? { status: 'expired' } : { status: 'answered', correct, points: answerPoints(correct, elapsed, limitMs) }, now);
  }
  if (!repo.runAnswers(db, run.id).some(isOpen)) endRun(context, run, 'finished', now);
  return { late };
}

const JOB = { name: 'ranked', writesData: true } as const;
const JOB_INTERVAL_MS = 60_000;

/** Ends the runs that were left, and closes the seasons that have ended. */
export function runRankedJob(context: AppContext, log: FastifyBaseLogger, now = new Date()): void {
  try {
    const left = endLeftRuns(context, now);
    if (left) log.info({ source: 'ranked', left }, `Ended ${left} ranked run(s) that were left.`);
    for (const { id, name } of closeEndedSeasons(context, now)) log.info({ source: 'ranked', seasonId: id }, `The ranked season ${name} has ended, and its best places are kept.`);
  } catch (error) {
    log.error({ source: 'ranked', err: error }, 'The job of Ranked mode failed.');
  }
}

/** Every minute. It waits for a backup, and skips its turn during a restore. */
export function scheduleRankedJob(app: FastifyInstance, context: AppContext): void {
  const run = () => void context.operation.runJob(JOB, () => runRankedJob(context, app.log));
  let timer: NodeJS.Timeout | undefined;
  app.addHook('onReady', async () => {
    run();
    timer = setInterval(run, JOB_INTERVAL_MS);
    timer.unref();
  });
  app.addHook('onClose', async () => clearInterval(timer));
}
