/** "Was this helpful?": what members answer, and what Moderators see of it. */
import { apiRequest } from '@agt/core/lib/client';

export type Answer = 'yes' | 'no';

/** How many members gave each answer to an article. Who they are is not in it. */
export interface FeedbackItem { id: string; title: string; yes: number; no: number }
export interface FeedbackPage { items: FeedbackItem[]; nextCursor: string | null }

const answerOf = (articleId: string) => `/api/member/articles/${encodeURIComponent(articleId)}/answer`;

/** The member's own. */
export const getAnswer = (articleId: string, signal?: AbortSignal) =>
  apiRequest<{ answer: Answer | null }>(answerOf(articleId), { signal }).then(({ answer }) => answer);

export const setAnswer = (articleId: string, answer: Answer) => apiRequest<{ answer: Answer }>(answerOf(articleId), { method: 'PUT', json: { answer } });

export const withdrawAnswer = (articleId: string) => apiRequest<null>(answerOf(articleId), { method: 'DELETE' });

export const listFeedback = (cursor: string | null, signal?: AbortSignal) =>
  apiRequest<FeedbackPage>(`/api/member/feedback${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`, { signal });

/** The next page after those shown. An answer given meanwhile can move an article there again: the newer counts replace its row. */
export function withNextPage(shown: FeedbackPage, next: FeedbackPage): FeedbackPage {
  const again = new Set(next.items.map(({ id }) => id));
  return { ...next, items: [...shown.items.filter(({ id }) => !again.has(id)), ...next.items] };
}
