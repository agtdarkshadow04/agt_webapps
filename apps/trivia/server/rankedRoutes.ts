/** Ranked mode: its public page, and a member's runs. The audit log has the run and the question's place, never an answer. */
import { setAudit } from '@agt/core/server/audit';
import { route } from '@agt/core/server/route';
import type { RouteDefinition } from '@agt/core/server/route';
import type { AppContext } from './context';
import { rankedPage } from './rankedBoard';
import { answerRanked, nextStep, startRun } from './rankedRuns';
import { setOnBoard } from './repository/ranked';
import { OnBoardBody, RankedAnswerBody, RankedAnswerResultSchema, RankedRunCreatedSchema, RankedSchema, RankedStepSchema, RunParams } from './schemas';

const TARGET = 'ranked_run';

export function rankedRoutes(context: AppContext): RouteDefinition[] {
  return [
    route({
      method: 'GET', url: '/api/ranked', auth: 'viewer', writesData: false,
      operationId: 'getRanked', tag: 'ranked', summary: 'Returns the rules of Ranked mode, the board of the season, and the Hall of Fame; a member also gets their own numbers.',
      description: 'The board has the display names of members who chose to be on it. `403 ranked_closed` while `ranked.enabled` is off.',
      schema: { response: { 200: RankedSchema } },
      handler: async ({ viewer }) => rankedPage(context, viewer?.id ?? null),
    }),

    route({
      method: 'PUT', url: '/api/member/ranked/board', auth: 'member', writesData: true,
      operationId: 'replaceOnBoard', tag: 'ranked', summary: 'Shows the member on the public board and in the Hall of Fame, or hides them.',
      schema: { body: OnBoardBody, response: { 200: OnBoardBody } },
      handler: async (request) => {
        const { onBoard } = request.body;
        setOnBoard(context.db, request.member!.id, onBoard);
        setAudit(request, { targetType: 'member', targetId: request.member!.id, details: { onBoard } });
        return { onBoard };
      },
    }),

    route({
      method: 'POST', url: '/api/member/ranked/runs', auth: 'member', writesData: true,
      operationId: 'startRankedRun', tag: 'ranked', summary: 'Draws a ranked run. One that the member still has open ends, and counts.',
      description: '`409 ranked_too_few` when the categories have too few questions, `409 ranked_cooldown` when the member has seen too many of them within `ranked.cooldownDays`.',
      schema: { response: { 201: RankedRunCreatedSchema } },
      handler: async (request, reply) => {
        const { id, questionCount } = startRun(context, request.member!.id);
        setAudit(request, { targetType: TARGET, targetId: id, details: { questionCount } });
        return reply.code(201).send({ run: { id, questionCount }, notices: [] });
      },
    }),

    route({
      method: 'POST', url: '/api/member/ranked/runs/:id/next', auth: 'member', writesData: true,
      operationId: 'nextRankedQuestion', tag: 'ranked', summary: 'Shows the question to answer now, or the totals once the run has ended.',
      description: 'The time of a question begins when it is shown first, and goes on when it is shown again. One whose time is up expires, and one that was withdrawn does not count.',
      schema: { params: RunParams, response: { 200: RankedStepSchema } },
      handler: async (request) => {
        const { id } = request.params;
        const step = nextStep(context, request.member!.id, id);
        setAudit(request, { targetType: TARGET, targetId: id.toLowerCase(), details: { position: step.question?.position ?? null } });
        return step;
      },
    }),

    route({
      method: 'POST', url: '/api/member/ranked/runs/:id/answers', auth: 'member', writesData: true,
      operationId: 'answerRankedQuestion', tag: 'ranked', summary: 'Answers the question that is shown. The first answer is final.',
      description: 'The reply does not say whether the answer was right. `409 question_not_current` for any other question.',
      schema: { params: RunParams, body: RankedAnswerBody, response: { 200: RankedAnswerResultSchema } },
      handler: async (request) => {
        const { params: { id }, body: { position, answer } } = request;
        const result = answerRanked(context, request.member!.id, id, position, answer);
        setAudit(request, { targetType: TARGET, targetId: id.toLowerCase(), details: { position, ...result } });
        return result;
      },
    }),
  ];
}
