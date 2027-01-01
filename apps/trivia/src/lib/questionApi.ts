/** Writing and review in the browser. */
import { apiRequest } from '@agt/core/lib/client';
import type { FieldError } from './errors';
import { filterParams } from './questionFilters';
import type { QuestionFilters } from './questionFilters';
import type { ManagedQuestion, ManagedQuestionDetails, QuestionActionName, QuestionCounts, QuestionInput } from './questions';

const QUESTIONS = '/api/member/questions';
const pathOf = (id: string) => `${QUESTIONS}/${encodeURIComponent(id)}`;

export interface QuestionPageData { items: ManagedQuestion[]; nextCursor: string | null; total: number }
export interface SavedQuestion { question: ManagedQuestionDetails; notices: FieldError[] }

export function listQuestions(filters: QuestionFilters, cursor: string | null, signal?: AbortSignal) {
  const params = filterParams(filters);
  if (cursor) params.set('cursor', cursor);
  return apiRequest<QuestionPageData>(`${QUESTIONS}?${params}`, { signal });
}
export const getQuestionCounts = (signal?: AbortSignal) => apiRequest<QuestionCounts>(`${QUESTIONS}/counts`, { signal });
export const getQuestion = (id: string, signal?: AbortSignal) => apiRequest<ManagedQuestionDetails>(pathOf(id), { signal });

export const createQuestion = (question: QuestionInput) => apiRequest<SavedQuestion>(QUESTIONS, { method: 'POST', json: question });
export const replaceQuestion = ({ id, version }: ManagedQuestion, question: QuestionInput) =>
  apiRequest<SavedQuestion>(pathOf(id), { method: 'PUT', json: { version, ...question } });

export type QuestionStepName = Exclude<QuestionActionName, 'edit'>;

/** Takes a step of the review; only a rejection has a note. The question is null once it is gone. */
export async function takeStep({ id, version }: ManagedQuestion, step: QuestionStepName, note?: string): Promise<ManagedQuestionDetails | null> {
  if (step === 'delete') {
    await apiRequest(`${pathOf(id)}?version=${version}`, { method: 'DELETE' });
    return null;
  }
  return (await apiRequest<SavedQuestion>(`${pathOf(id)}/${step}`, { method: 'POST', json: { version, note } })).question;
}
