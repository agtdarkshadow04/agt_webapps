/** "Was this helpful?": members answer once for each article they can read, and Moderators see the counts, never who answered. */
import type { FastifyRequest } from 'fastify';
import { isUuidV4 } from '@agt/core/lib/validation';
import { setAudit } from '@agt/core/server/audit';
import { decodeSortedCursor, encodeSortedCursor } from '@agt/core/server/cursor';
import { HttpError } from '@agt/core/server/http';
import { route } from '@agt/core/server/route';
import type { RouteDefinition } from '@agt/core/server/route';
import { NoContent } from '@agt/core/server/schemas';
import { moderator } from './access';
import type { AppContext } from './context';
import * as repo from './repository';
import { AnswerInputSchema, AnswerSchema, FeedbackPageSchema, FeedbackQuery, IdParams, SavedAnswerSchema } from './schemas';

const PAGE_SIZE = 50;
const ORDER = { sort: 'feedback', order: 'desc' };

export function feedbackRoutes(context: AppContext): RouteDefinition[] {
  /** The member, and the article they ask for, which has to be at or below their level. */
  function asked({ member }: FastifyRequest, id: string) {
    const article = isUuidV4(id) ? repo.getArticle(context.db, id, member!.securityLevel) : null;
    if (!article) throw new HttpError(404, 'not_found', 'Article not found.');
    return { articleId: article.id, title: article.title, memberId: member!.id };
  }
  /** The log says that a member answered, not what. */
  const audited = (request: FastifyRequest, { articleId, title }: ReturnType<typeof asked>) =>
    setAudit(request, { targetType: repo.ARTICLE, targetId: articleId, details: { title } });

  return [
    route({
      method: 'GET', url: '/api/member/articles/:id/answer', auth: 'member', writesData: false,
      operationId: 'getAnswer', tag: 'feedback', summary: 'Returns the member\'s own answer to "Was this helpful?", or null.',
      schema: { params: IdParams, response: { 200: AnswerSchema } },
      handler: async (request) => {
        const { articleId, memberId } = asked(request, request.params.id);
        return { answer: repo.getAnswer(context.db, articleId, memberId) };
      },
    }),

    route({
      method: 'PUT', url: '/api/member/articles/:id/answer', auth: 'member', writesData: true,
      operationId: 'setAnswer', tag: 'feedback', summary: 'Answers "Was this helpful?", in place of the member\'s earlier answer.',
      schema: { params: IdParams, body: AnswerInputSchema, response: { 200: SavedAnswerSchema } },
      handler: async (request) => {
        const to = asked(request, request.params.id);
        audited(request, to);
        const { answer } = request.body;
        repo.setAnswer(context.db, to.articleId, to.memberId, answer);
        return { answer, notices: [] };
      },
    }),

    route({
      method: 'DELETE', url: '/api/member/articles/:id/answer', auth: 'member', writesData: true,
      operationId: 'withdrawAnswer', tag: 'feedback', summary: 'Takes the member\'s answer back, if there is one.',
      schema: { params: IdParams, response: { 204: NoContent } },
      handler: async (request, reply) => {
        const to = asked(request, request.params.id);
        audited(request, to);
        repo.deleteAnswer(context.db, to.articleId, to.memberId);
        return reply.code(204).send(null);
      },
    }),

    route({
      method: 'GET', url: '/api/member/feedback', auth: 'member', writesData: false,
      operationId: 'listFeedback', tag: 'feedback', summary: 'Counts the answers to each article at or below the member\'s level, most No first (Moderators).',
      schema: { querystring: FeedbackQuery, response: { 200: FeedbackPageSchema } },
      handler: async (request) => {
        const { securityLevel: level } = moderator(request);
        const { cursor, limit = PAGE_SIZE } = request.query;
        const { items, next } = repo.listFeedback(context.db, { level, limit, after: decodeSortedCursor(cursor, ORDER) });
        return { items, nextCursor: next && encodeSortedCursor(ORDER, next) };
      },
    }),
  ];
}
