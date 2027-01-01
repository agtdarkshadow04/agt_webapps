/** The calls of the categories and quizzes. */
import { ApiError, apiRequest } from '@agt/core/lib/client';
import type { AnswerCheck, PublicCategory, PublicQuiz, QuizLength } from './api';
import type { PlayerAnswer } from './questionTypes';

export const listCategories = (signal?: AbortSignal) => apiRequest<{ items: PublicCategory[] }>('/api/categories', { signal }).then(({ items }) => items);

export const getQuiz = (categoryId: string, length: QuizLength) =>
  apiRequest<PublicQuiz>(`/api/categories/${encodeURIComponent(categoryId)}/quiz?length=${length}`);

/** `withdrawn` when nobody can play the question any more, such as after it was unpublished. */
export async function checkAnswer(attemptToken: string, questionId: string, answer: PlayerAnswer): Promise<AnswerCheck | 'withdrawn'> {
  try {
    return await apiRequest<AnswerCheck>('/api/quiz/check', { method: 'POST', json: { attemptToken, questionId, answer } });
  } catch (error) {
    if (error instanceof ApiError && error.status === 404 && error.code === 'not_found') return 'withdrawn';
    throw error;
  }
}
