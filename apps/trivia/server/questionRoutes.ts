/** Writing and reviewing questions. `src/lib/questionAccess.ts` says who may do what. The audit log never has a question's text or a note. */
import type { FastifyRequest } from 'fastify';
import { isUuidV4 } from '@agt/core/lib/validation';
import { setAudit } from '@agt/core/server/audit';
import { decodeCursor, encodeCursor } from '@agt/core/server/cursor';
import { HttpError } from '@agt/core/server/http';
import { uploadsOwnedBy } from '@agt/core/server/repository/uploads';
import { route } from '@agt/core/server/route';
import type { RouteDefinition } from '@agt/core/server/route';
import { NoContent } from '@agt/core/server/schemas';
import type { FieldError } from '../src/lib/errors';
import { canSeeQuestion, canWrite, defaultCredit, isReviewer, questionActions, statusAfterEdit } from '../src/lib/questionAccess';
import { checkFilters } from '../src/lib/questionFilters';
import { changedQuestionFields, checkQuestion, noteError, questionError, questionNotices } from '../src/lib/questionInput';
import type { QuestionStatus } from '../src/lib/questionRules';
import type { ManagedQuestion, ManagedQuestionDetails, QuestionActionName, QuestionContent, QuestionEventName, QuestionInput } from '../src/lib/questions';
import type { AppContext } from './context';
import { getCategory } from './repository/categories';
import * as repo from './repository/questionReview';
import { insertQuestion } from './repository/questions';
import { listReports } from './repository/reports';
import {
  ManagedQuestionPageSchema, ManagedQuestionSchema, QuestionCountsSchema, QuestionInputSchema, QuestionListQuery, QuestionParams, QuestionRejectSchema,
  QuestionReplaceSchema, QuestionResultSchema, QuestionVersionQuery, QuestionVersionSchema,
} from './schemas';

const PAGE_SIZE = 24;
const TAG = 'questions';

/** The steps of the review without a note. Each answers with the question after it. */
const STEPS = {
  submit: { to: 'pending', event: 'submitted', operationId: 'submitQuestion', summary: 'Submits a draft or a rejected question for review.' },
  approve: { to: 'approved', event: 'approved', operationId: 'approveQuestion', summary: 'Approves a question that waits for review, which puts it in the game (Moderators).' },
  unpublish: { to: 'draft', event: 'unpublished', operationId: 'unpublishQuestion', summary: 'Takes an approved question out of the game: it is a draft again (Moderators).' },
} as const satisfies Partial<Record<QuestionActionName, { to: QuestionStatus; event: QuestionEventName; operationId: string; summary: string }>>;

const conflict = () => new HttpError(409, 'conflict', 'The question has changed meanwhile. Load it again.');

function refuse(errors: FieldError[]): void {
  if (errors.length > 0) throw new HttpError(400, 'validation_failed', 'The question is not complete or has mistakes.', errors);
}

export function questionRoutes(context: AppContext): RouteDefinition[] {
  const { db } = context;

  function writerOf({ member }: FastifyRequest) {
    if (!canWrite(member!)) throw new HttpError(403, 'forbidden', 'Only Editors and Moderators work on questions.');
    return member!;
  }

  /** What the member may not see does not exist for them. */
  function find(request: FastifyRequest, id: string): ManagedQuestion {
    const member = writerOf(request);
    const question = isUuidV4(id) ? repo.getManagedQuestion(db, id.toLowerCase()) : null;
    if (!question || !canSeeQuestion(member, question)) throw new HttpError(404, 'not_found', 'There is no such question.');
    return question;
  }

  /** The question at this version, if the member may do this with it. */
  function findFor(action: QuestionActionName, request: FastifyRequest, id: string, version: number): ManagedQuestion {
    const question = find(request, id);
    if (question.version !== version) throw conflict();
    if (!questionActions(request.member!, question).includes(action)) throw new HttpError(403, 'forbidden', 'You may not do this with this question.');
    return question;
  }

  function details(request: FastifyRequest, id: string): ManagedQuestionDetails {
    const question = find(request, id);
    return { ...question, events: repo.questionEvents(db, question.id), reports: isReviewer(request.member!) ? listReports(db, question.id) : [], actions: questionActions(request.member!, question) };
  }

  /** The question as it is stored. It shows the image that it has already, or one that the member uploaded. */
  function checked(request: FastifyRequest, raw: QuestionInput, before: ManagedQuestion | null): QuestionContent {
    const member = request.member!;
    const { question, errors } = checkQuestion(raw);
    const { categoryId, imageId } = question;
    const knownCategory = !categoryId || (isUuidV4(categoryId) && getCategory(db, categoryId) !== null);
    const knownImage = imageId === null || imageId === before?.imageId || uploadsOwnedBy(db, [imageId], member.id).has(imageId);
    refuse([
      ...errors,
      ...(knownCategory ? [] : [questionError('categoryId', 'not_allowed')]),
      ...(knownImage ? [] : [questionError('imageId', 'not_allowed')]),
      ...(raw.authorCredit === undefined || isReviewer(member) ? [] : [questionError('authorCredit', 'not_allowed')]),
    ]);
    if (raw.authorCredit !== undefined) return question;
    return { ...question, authorCredit: before ? before.authorCredit : defaultCredit(member.displayName) };
  }

  const noticesOf = (request: FastifyRequest, question: QuestionContent, id: string | null): FieldError[] => [
    ...(repo.promptTaken(db, request.member!, { ...question, id }) ? [questionError('prompt', 'duplicate')] : []),
    ...questionNotices(question),
  ];

  const audited = (request: FastifyRequest, { id }: { id: string }, more: Record<string, unknown> = {}) =>
    setAudit(request, { targetType: 'question', targetId: id, details: more });

  /** Takes a question to its next status, with the step in its history. */
  function takeStep(request: FastifyRequest, question: ManagedQuestion, to: QuestionStatus, event: QuestionEventName, note?: string) {
    const member = request.member!;
    db.transaction(() => {
      if (!repo.setQuestionStatus(db, question.id, question.version, to, member.id, note)) throw conflict();
      repo.insertQuestionEvent(db, question.id, member, event, note);
    })();
    audited(request, question, { from: question.status, to });
    return { question: details(request, question.id), notices: [] };
  }

  return [
    route({
      method: 'GET', url: '/api/member/questions', auth: 'member', writesData: false,
      operationId: 'listQuestions', tag: TAG, summary: 'Lists the questions that the caller works on: an Editor\'s own, and for Moderators everyone\'s.',
      description: 'The last changed first. Those with the status `pending` or with open reports begin with the one that has waited longest instead.',
      schema: { querystring: QuestionListQuery, response: { 200: ManagedQuestionPageSchema } },
      handler: async (request) => {
        const viewer = writerOf(request);
        const { cursor, limit = PAGE_SIZE, ...raw } = request.query;
        const { filters, errors } = checkFilters(raw);
        if (errors.length > 0) throw new HttpError(400, 'validation_failed', 'A filter is wrong.', errors);
        const { items, next, total } = repo.listManagedQuestions(db, { viewer, filters, limit, after: decodeCursor(cursor) });
        return { items, nextCursor: next && encodeCursor(next), total };
      },
    }),

    route({
      method: 'GET', url: '/api/member/questions/counts', auth: 'member', writesData: false,
      operationId: 'getQuestionCounts', tag: TAG, summary: 'Counts the caller\'s questions that were rejected and, for Moderators, those that wait for review or have an open report.',
      schema: { response: { 200: QuestionCountsSchema } },
      handler: async (request) => repo.questionCounts(db, writerOf(request)),
    }),

    route({
      method: 'POST', url: '/api/member/questions', auth: 'member', writesData: true,
      operationId: 'createQuestion', tag: TAG, summary: 'Creates a draft of the caller\'s own.',
      schema: { body: QuestionInputSchema, response: { 201: QuestionResultSchema } },
      handler: async (request, reply) => {
        const member = writerOf(request);
        const question = checked(request, request.body as QuestionInput, null);
        const notices = noticesOf(request, question, null);
        const { id } = db.transaction(() => {
          const created = insertQuestion(db, { ...question, status: 'draft', createdBy: member.id, reviewNote: '' });
          repo.insertQuestionEvent(db, created.id, member, 'created');
          return created;
        })();
        audited(request, { id }, { type: question.type, image: question.imageId !== null });
        return reply.code(201).send({ question: details(request, id), notices });
      },
    }),

    route({
      method: 'GET', url: '/api/member/questions/:id', auth: 'member', writesData: false,
      operationId: 'getQuestion', tag: TAG, summary: 'Returns a question to its writer or a Moderator, with its correct answer, its history and what the caller may do.',
      schema: { params: QuestionParams, response: { 200: ManagedQuestionSchema } },
      handler: async (request) => details(request, request.params.id),
    }),

    route({
      method: 'PUT', url: '/api/member/questions/:id', auth: 'member', writesData: true,
      operationId: 'replaceQuestion', tag: TAG, summary: 'Replaces what a question says: its writer until it is approved, and Moderators always.',
      description: 'A rejected question is a draft again after it. An approved one stays in the game, with the change.',
      schema: { params: QuestionParams, body: QuestionReplaceSchema, response: { 200: QuestionResultSchema } },
      handler: async (request) => {
        const { version, ...raw } = request.body;
        const member = writerOf(request);
        const before = findFor('edit', request, request.params.id, version);
        const question = checked(request, raw as QuestionInput, before);
        db.transaction(() => {
          if (!repo.updateQuestion(db, before.id, version, question, statusAfterEdit(before.status), member.id)) throw conflict();
          if (before.createdById !== member.id || before.status === 'approved') repo.insertQuestionEvent(db, before.id, member, 'edited');
        })();
        audited(request, before, { changed: changedQuestionFields(before, question) });
        return { question: details(request, before.id), notices: noticesOf(request, question, before.id) };
      },
    }),

    route({
      method: 'DELETE', url: '/api/member/questions/:id', auth: 'member', writesData: true,
      operationId: 'deleteQuestion', tag: TAG, summary: 'Deletes a question for good: its writer until it is approved, and Moderators always.',
      schema: { params: QuestionParams, querystring: QuestionVersionQuery, response: { 204: NoContent } },
      handler: async (request, reply) => {
        const question = findFor('delete', request, request.params.id, request.query.version);
        if (!repo.deleteQuestion(db, question.id, question.version)) throw conflict();
        audited(request, question, { status: question.status });
        return reply.code(204).send(null);
      },
    }),

    ...(Object.keys(STEPS) as (keyof typeof STEPS)[]).map((step) => {
      const { to, event, ...operation } = STEPS[step];
      return route({
        method: 'POST', url: `/api/member/questions/:id/${step}`, auth: 'member', writesData: true, ...operation, tag: TAG,
        schema: { params: QuestionParams, body: QuestionVersionSchema, response: { 200: QuestionResultSchema } },
        handler: async (request) => takeStep(request, findFor(step, request, request.params.id, request.body.version), to, event),
      });
    }),

    route({
      method: 'POST', url: '/api/member/questions/:id/reject', auth: 'member', writesData: true,
      operationId: 'rejectQuestion', tag: TAG, summary: 'Rejects a question that waits for review, with a note that tells its writer why (Moderators).',
      schema: { params: QuestionParams, body: QuestionRejectSchema, response: { 200: QuestionResultSchema } },
      handler: async (request) => {
        const { version } = request.body;
        const note = request.body.note.trim();
        const question = findFor('reject', request, request.params.id, version);
        const error = noteError(note);
        if (error) refuse([error]);
        return takeStep(request, question, 'rejected', 'rejected', note);
      },
    }),
  ];
}
