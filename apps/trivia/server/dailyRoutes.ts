/** The Daily Challenge for visitors, who leave nothing behind, and for members. */
import { isUuidV4 } from '@agt/core/lib/validation';
import { setAudit } from '@agt/core/server/audit';
import { route } from '@agt/core/server/route';
import type { RouteDefinition } from '@agt/core/server/route';
import type { AppContext } from './context';
import { answerDaily, checkDailyAnswer, todaysChallenge } from './daily';
import { AnswerCheckSchema, DailyAnswerBody, DailyAnswerResultSchema, DailySchema } from './schemas';

export function dailyRoutes(context: AppContext): RouteDefinition[] {
  const limit = () => context.config.quizChecks;
  return [
    route({
      method: 'GET', url: '/api/daily', auth: 'viewer', writesData: false,
      operationId: 'getDaily', tag: 'daily', summary: 'Returns the Daily Challenge: the same questions for everyone each day (UTC), without their answers.',
      description: 'A member also gets their attempt and streak, and, once they have begun, only the questions still to answer. `403 daily_closed` while `daily.enabled` is off.',
      schema: { response: { 200: DailySchema } },
      handler: async ({ viewer }) => todaysChallenge(context, viewer?.id ?? null),
    }),

    route({
      method: 'POST', url: '/api/daily/check', auth: 'none', csrf: true, writesData: false, rateLimit: { limit },
      operationId: 'checkDailyAnswer', tag: 'daily', summary: 'Checks a visitor\'s answer to a question of today and returns the correct one.',
      description: 'Nothing is stored: a member uses `answerDaily`. `409 daily_day_over` when `day` is not today.',
      schema: { body: DailyAnswerBody, response: { 200: AnswerCheckSchema } },
      handler: async (request) => {
        const { body } = request;
        if (isUuidV4(body.questionId)) setAudit(request, { targetType: 'question', targetId: body.questionId.toLowerCase() });
        return checkDailyAnswer(context, body);
      },
    }),

    route({
      method: 'POST', url: '/api/member/daily/answers', auth: 'member', writesData: true, rateLimit: { limit },
      operationId: 'answerDaily', tag: 'daily', summary: 'Checks the member\'s answer to a question of today and keeps whether it was right.',
      description: 'The first answer begins the member\'s one attempt of the day, and each answer is final: `409 daily_answered` after that. `404 not_found` for a question that was withdrawn.',
      schema: { body: DailyAnswerBody, response: { 200: DailyAnswerResultSchema } },
      handler: async (request) => {
        const { attemptId, ...result } = answerDaily(context, request.member!.id, request.body);
        setAudit(request, { targetType: 'daily_attempt', targetId: attemptId, details: { day: request.body.day, finished: result.attempt.finished } });
        return result;
      },
    }),
  ];
}
