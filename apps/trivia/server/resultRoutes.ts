/** A member's own results. */
import { setAudit } from '@agt/core/server/audit';
import { decodeCursor, encodeCursor } from '@agt/core/server/cursor';
import { route } from '@agt/core/server/route';
import type { RouteDefinition } from '@agt/core/server/route';
import { NoContent } from '@agt/core/server/schemas';
import type { AppContext } from './context';
import { dailyEnabled, memberStreak } from './daily';
import { myRanked, rankedEnabled } from './rankedBoard';
import * as repo from './repository/results';
import { memberStats, resultRecord, saveResult } from './results';
import { MemberStatsSchema, ResultCreateBody, ResultCreatedSchema, ResultListQuery, ResultPageSchema } from './schemas';

const PAGE_SIZE = 20;

export function resultRoutes(context: AppContext): RouteDefinition[] {
  return [
    route({
      method: 'POST', url: '/api/member/results', auth: 'member', writesData: true,
      operationId: 'createResult', tag: 'results', summary: 'Grades a finished quiz and adds it to the member\'s history.',
      description: 'The answers are those of the quiz that `attemptToken` was drawn for, in its order. A quiz is kept once: sent again, it returns `200` with the result that was kept.',
      schema: { body: ResultCreateBody, response: { 200: ResultCreatedSchema, 201: ResultCreatedSchema } },
      handler: async (request, reply) => {
        const { result, skipped, repeated } = saveResult(context, request.member!.id, request.body);
        const { categoryId, length, score, total } = result;
        setAudit(request, { targetType: 'result', targetId: result.id, details: { categoryId, length, score, total } });
        return reply.code(repeated ? 200 : 201).send({ result: resultRecord(result), skipped, notices: [] });
      },
    }),

    route({
      method: 'GET', url: '/api/member/results', auth: 'member', writesData: false,
      operationId: 'listResults', tag: 'results', summary: 'Lists the member\'s results, the newest first.',
      schema: { querystring: ResultListQuery, response: { 200: ResultPageSchema } },
      handler: async ({ member, query: { cursor, limit = PAGE_SIZE, categoryId } }) => {
        const found = repo.listResults(context.db, member!.id, categoryId?.toLowerCase() ?? null, decodeCursor(cursor), limit);
        const items = found.slice(0, limit).map(resultRecord);
        const last = items.at(-1);
        return { items, nextCursor: last && found.length > limit ? encodeCursor({ createdAt: last.finishedAt, id: last.id }) : null };
      },
    }),

    route({
      method: 'DELETE', url: '/api/member/results', auth: 'member', writesData: true,
      operationId: 'deleteResults', tag: 'results', summary: 'Deletes every result of the member.',
      schema: { response: { 204: NoContent } },
      handler: async (request, reply) => {
        const id = request.member!.id;
        setAudit(request, { targetType: 'member', targetId: id, details: { deleted: repo.deleteResults(context.db, id) } });
        return reply.code(204).send(null);
      },
    }),

    route({
      method: 'GET', url: '/api/member/stats', auth: 'member', writesData: false,
      operationId: 'getMemberStats', tag: 'results', summary: 'Returns how the member did in each category, the one played last first, their Daily Challenge streak, and their ranked runs.',
      schema: { response: { 200: MemberStatsSchema } },
      handler: async ({ member }) => {
        const { id } = member!;
        const ranked = myRanked(context, id);
        return {
          categories: memberStats(context, id),
          dailyStreak: dailyEnabled(context) ? memberStreak(context, id) : null,
          ranked: rankedEnabled(context) || ranked.history.length ? ranked : null,
        };
      },
    }),
  ];
}
