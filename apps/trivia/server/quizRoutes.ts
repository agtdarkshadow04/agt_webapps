/** Playing: the categories, a quiz, and the check of an answer. All of it is public, and none of it stores anything. */
import { isUuidV4 } from '@agt/core/lib/validation';
import { setAudit } from '@agt/core/server/audit';
import { route } from '@agt/core/server/route';
import type { RouteDefinition } from '@agt/core/server/route';
import type { AppContext } from './context';
import { checkAnswer, publicCategory, publicQuiz } from './quiz';
import { listCategories } from './repository/categories';
import { AnswerCheckBody, AnswerCheckSchema, CategoryListSchema, CategoryParams, QuizQuery, QuizSchema } from './schemas';

export function quizRoutes(context: AppContext): RouteDefinition[] {
  return [
    route({
      method: 'GET', url: '/api/categories', auth: 'none', writesData: false,
      operationId: 'listCategories', tag: 'quiz', summary: 'Lists the categories in the order players see them, with their number of approved questions.',
      schema: { response: { 200: CategoryListSchema } },
      // Always `context.db`, never a copy of it: a restore puts another database there.
      handler: async () => ({ items: listCategories(context.db).map(publicCategory), nextCursor: null }),
    }),

    route({
      method: 'GET', url: '/api/categories/:id/quiz', auth: 'none', writesData: false,
      operationId: 'getQuiz', tag: 'quiz', summary: 'Draws a random quiz from a category\'s approved questions.',
      description: 'Every call draws anew, with a signed `attempt` that `checkQuizAnswer` takes. The correct answers are not in it.',
      schema: { params: CategoryParams, querystring: QuizQuery, response: { 200: QuizSchema } },
      handler: async ({ params, query }) => publicQuiz(context, params.id, query.length),
    }),

    route({
      method: 'POST', url: '/api/quiz/check', auth: 'none', csrf: true, writesData: false,
      rateLimit: { limit: () => context.config.quizChecks },
      operationId: 'checkQuizAnswer', tag: 'quiz', summary: 'Checks one answer of a drawn quiz and returns the correct one.',
      schema: { body: AnswerCheckBody, response: { 200: AnswerCheckSchema } },
      handler: async (request) => {
        const { body } = request;
        // The question, never the answer.
        if (isUuidV4(body.questionId)) setAudit(request, { targetType: 'question', targetId: body.questionId.toLowerCase() });
        return checkAnswer(context, body);
      },
    }),
  ];
}
