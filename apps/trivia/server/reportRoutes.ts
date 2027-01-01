/** Reports: any member says what is wrong with a question in the game, and a Moderator closes it. The audit log never has their texts. */
import { isUuidV4 } from '@agt/core/lib/validation';
import { setAudit } from '@agt/core/server/audit';
import { HttpError } from '@agt/core/server/http';
import { route } from '@agt/core/server/route';
import type { RouteDefinition } from '@agt/core/server/route';
import type { FieldError } from '../src/lib/errors';
import { isReviewer } from '../src/lib/questionAccess';
import { checkReport, resolutionNoteError } from '../src/lib/reports';
import type { AppContext } from './context';
import { getQuestion } from './repository/questions';
import * as repo from './repository/reports';
import { QuestionParams, ReportCloseSchema, ReportInputSchema, ReportResultSchema } from './schemas';

const TAG = 'reports';
const CLOSING = {
  resolve: { status: 'resolved', operationId: 'resolveReport', summary: 'Closes a report whose problem is solved (Moderators).' },
  dismiss: { status: 'dismissed', operationId: 'dismissReport', summary: 'Closes a report that needs no change (Moderators).' },
} as const;

function refuse(errors: FieldError[]): void {
  if (errors.length > 0) throw new HttpError(400, 'validation_failed', 'The report is not complete or has mistakes.', errors);
}

export function reportRoutes({ db }: AppContext): RouteDefinition[] {
  return [
    route({
      method: 'POST', url: '/api/member/questions/:id/reports', auth: 'member', writesData: true,
      operationId: 'reportQuestion', tag: TAG, summary: 'Reports a problem with a question in the game to the Moderators.',
      description: 'Each member has one open report for a question: `409 report_exists` otherwise.',
      schema: { params: QuestionParams, body: ReportInputSchema, response: { 201: ReportResultSchema } },
      handler: async (request, reply) => {
        const member = request.member!;
        const question = isUuidV4(request.params.id) ? getQuestion(db, request.params.id.toLowerCase()) : null;
        if (question?.status !== 'approved') throw new HttpError(404, 'not_found', 'There is no such question in the game.');
        const { report, errors } = checkReport(request.body, question.type);
        refuse(errors);
        if (repo.hasOpenReport(db, question.id, member.id)) throw new HttpError(409, 'report_exists', 'You have reported this question already.');
        const created = repo.insertReport(db, question.id, member.id, report);
        setAudit(request, { targetType: 'report', targetId: created.id, details: { questionId: question.id, reason: created.reason } });
        return reply.code(201).send({ report: created, notices: [] });
      },
    }),

    ...(Object.keys(CLOSING) as (keyof typeof CLOSING)[]).map((step) => {
      const { status, ...operation } = CLOSING[step];
      return route({
        method: 'POST', url: `/api/member/reports/:id/${step}`, auth: 'member', writesData: true, ...operation, tag: TAG,
        schema: { params: QuestionParams, body: ReportCloseSchema, response: { 200: ReportResultSchema } },
        handler: async (request) => {
          const member = request.member!;
          if (!isReviewer(member)) throw new HttpError(403, 'forbidden', 'Only Moderators close reports.');
          const before = isUuidV4(request.params.id) ? repo.getReport(db, request.params.id.toLowerCase()) : null;
          if (!before) throw new HttpError(404, 'not_found', 'There is no such report.');
          const note = request.body.note.trim();
          const error = resolutionNoteError(note);
          if (error) refuse([error]);
          if (!repo.closeReport(db, before.id, status, member.id, note)) throw new HttpError(409, 'conflict', 'The report is closed already.');
          setAudit(request, { targetType: 'report', targetId: before.id, details: { questionId: before.questionId } });
          const { questionId: _question, ...report } = repo.getReport(db, before.id)!;
          return { report, notices: [] };
        },
      });
    }),
  ];
}
