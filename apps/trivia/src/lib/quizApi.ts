/** The calls of the game's pages. */
import { ApiError, apiRequest } from '@agt/core/lib/client';
import type { AnswerCheck, Daily, DailyAnswerResult, HomeContent, MemberStats, PublicCategory, PublicQuiz, QuizLength, QuizResultRecord, Ranked, RankedStep } from './api';
import type { PlayerAnswer } from './questionTypes';

export const listCategories = (signal?: AbortSignal) => apiRequest<{ items: PublicCategory[] }>('/api/categories', { signal }).then(({ items }) => items);

export const getQuiz = (categoryId: string, length: QuizLength) =>
  apiRequest<PublicQuiz>(`/api/categories/${encodeURIComponent(categoryId)}/quiz?length=${length}`);

/** A question that was withdrawn is a `404`; any other error is one. */
async function orWithdrawn<T>(answer: Promise<T>): Promise<T | 'withdrawn'> {
  try {
    return await answer;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404 && error.code === 'not_found') return 'withdrawn';
    throw error;
  }
}

/** `withdrawn` when nobody can play the question any more, such as after it was unpublished. */
export const checkAnswer = (attemptToken: string, questionId: string, answer: PlayerAnswer) =>
  orWithdrawn(apiRequest<AnswerCheck>('/api/quiz/check', { method: 'POST', json: { attemptToken, questionId, answer } }));

export const getHome = (signal: AbortSignal) => apiRequest<HomeContent>('/api/home', { signal });

export const getDaily = () => apiRequest<Daily>('/api/daily');

export interface DailyAnswer { day: string; questionId: string; answer: PlayerAnswer }

/** A visitor's answer. Nothing is kept. */
export const checkDailyAnswer = (answer: DailyAnswer) => orWithdrawn(apiRequest<AnswerCheck>('/api/daily/check', { method: 'POST', json: answer }));
/** A member's answer, which is final. */
export const answerDaily = (answer: DailyAnswer) => orWithdrawn(apiRequest<DailyAnswerResult>('/api/member/daily/answers', { method: 'POST', json: answer }));

export const saveResult = (attemptToken: string, answers: { questionId: string; answer: PlayerAnswer }[]) =>
  apiRequest<{ result: QuizResultRecord; skipped: number }>('/api/member/results', { method: 'POST', json: { attemptToken, answers } });

export const getMemberStats = (signal?: AbortSignal) => apiRequest<MemberStats>('/api/member/stats', { signal });

export function listResults(categoryId: string, cursor: string | null, signal?: AbortSignal) {
  const params = new URLSearchParams({ ...(categoryId && { categoryId }), ...(cursor && { cursor }) });
  return apiRequest<{ items: QuizResultRecord[]; nextCursor: string | null }>(`/api/member/results?${params}`, { signal });
}

export const clearResults = () => apiRequest<void>('/api/member/results', { method: 'DELETE' });

export const getRanked = (signal?: AbortSignal) => apiRequest<Ranked>('/api/ranked', { signal });

/** Shows the member on the public board, or hides them. */
export const setOnBoard = (onBoard: boolean) => apiRequest<void>('/api/member/ranked/board', { method: 'PUT', json: { onBoard } });

export const startRankedRun = () => apiRequest<{ run: { id: string } }>('/api/member/ranked/runs', { method: 'POST' }).then(({ run }) => run.id);

const runUrl = (runId: string) => `/api/member/ranked/runs/${encodeURIComponent(runId)}`;
/** Shows the next question, or the totals once the run has ended. */
export const nextRanked = (runId: string) => apiRequest<RankedStep>(`${runUrl(runId)}/next`, { method: 'POST' });
export const answerRanked = (runId: string, position: number, answer: PlayerAnswer) =>
  apiRequest<{ late: boolean }>(`${runUrl(runId)}/answers`, { method: 'POST', json: { position, answer } });
