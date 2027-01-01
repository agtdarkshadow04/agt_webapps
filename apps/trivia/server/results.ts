/** Members' score history. The server grades a finished quiz itself, and nobody but the member sees the result. */
import { HttpError } from '@agt/core/server/http';
import type { CategoryStats, QuizResultRecord } from '../src/lib/api';
import { gradeAnswer } from '../src/lib/grading';
import type { PlayerAnswer } from '../src/lib/questionTypes';
import { displayPercent, scorePercent } from '../src/lib/quiz';
import { questionsDigest, requireAttempt } from './attempts';
import type { AppContext } from './context';
import { assertValidAnswer } from './quiz';
import { getCategory } from './repository/categories';
import { getQuestion } from './repository/questions';
import * as repo from './repository/results';

/** How many of a category's latest results show how a member is doing. */
const RECENT_RESULTS = 10;

export const resultRecord = (result: repo.StoredResult): QuizResultRecord => ({ ...result, percent: scorePercent(result.score, result.total) });

export interface FinishedQuiz {
  attemptToken: string;
  /** In the order that the questions were drawn. */
  answers: { questionId: string; answer: PlayerAnswer }[];
}

/**
 * Grades and keeps a finished quiz, once: sent again, it returns what was kept. A question that was withdrawn meanwhile does not
 * count, and `skipped` says how many.
 */
export function saveResult({ db }: AppContext, memberId: string, { attemptToken, answers }: FinishedQuiz, now = new Date()) {
  const { attemptId, categoryId, length, questionsDigest: drawn } = requireAttempt(db, attemptToken, now);
  if (questionsDigest(answers.map(({ questionId }) => questionId)) !== drawn) {
    throw new HttpError(400, 'attempt_invalid', 'The answers are not those of the quiz that was drawn.', undefined, { reason: 'mismatch' });
  }
  const saved = repo.resultOfAttempt(db, attemptId);
  if (saved) {
    if (saved.memberId !== memberId) throw new HttpError(409, 'conflict', 'Another member has saved this quiz.');
    const { memberId: _member, ...result } = saved;
    return { result, skipped: 0, repeated: true };
  }
  const category = getCategory(db, categoryId);
  // The token proves that the server drew these questions, each once.
  const graded = answers.flatMap(({ questionId, answer }) => {
    const question = getQuestion(db, questionId.toLowerCase());
    if (question?.status !== 'approved' || question.categoryId !== categoryId) return [];
    assertValidAnswer(question, answer);
    return [{ questionId: question.id, correct: gradeAnswer(question, answer) }];
  });
  if (!category || !graded.length) throw new HttpError(409, 'nothing_to_save', 'None of the questions can be played any more, so there is no result.');
  return { result: repo.insertResult(db, { memberId, category, length, attemptId, answers: graded }, now), skipped: answers.length - graded.length, repeated: false };
}

export function memberStats({ db }: AppContext, memberId: string): CategoryStats[] {
  const recent = repo.recentScores(db, memberId, RECENT_RESULTS);
  return repo.categoryScores(db, memberId).map(({ best, average, ...category }) => ({
    ...category,
    bestPercent: displayPercent(best),
    averagePercent: displayPercent(average),
    recentPercents: recent.filter(({ categoryId }) => categoryId === category.categoryId).map(({ score, total }) => scorePercent(score, total)),
  }));
}
