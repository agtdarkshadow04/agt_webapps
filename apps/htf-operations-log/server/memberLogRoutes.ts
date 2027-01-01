/** Writing and review, for members. `server/logWorkflow.ts` decides who may do what. */
import type { TSchema } from '@sinclair/typebox';
import type { FastifyRequest } from 'fastify';
import { setAudit } from '@agt/core/server/audit';
import { decodeCursor, encodeCursor } from '@agt/core/server/cursor';
import { savingDraft } from '@agt/core/server/repository/drafts';
import { route } from '@agt/core/server/route';
import type { RouteDefinition } from '@agt/core/server/route';
import { NoContent } from '@agt/core/server/schemas';
import type { AppContext } from './context';
import { LOG_STEPS, PROPOSAL_STEPS, logWorkflow } from './logWorkflow';
import type { LogStep, ProposalStep } from './logWorkflow';
import { checkedFilters } from './publicLogRoutes';
import * as repo from './repository/writing';
import {
  LogCountsSchema, LogCreateSchema, LogNamesSchema, LogNoteSchema, LogParams, LogProposalSchema, LogPublishSchema, LogReplaceSchema, LogResultSchema,
  LogStepResultSchema, LogVersionQuery, LogVersionSchema, ManagedLogListQuery, ManagedLogPageSchema, ManagedLogSchema, ProposalNoteSchema, ProposalVersionSchema,
} from './schemas';

export const PAGE_SIZE = 24;

const OPERATIONS: Record<LogStep, { operationId: string; summary: string }> = {
  submit: { operationId: 'submitLog', summary: 'Submits a log for review (its author).' },
  withdraw: { operationId: 'withdrawLog', summary: 'Takes a submitted log back as a draft (its author).' },
  publish: { operationId: 'publishLog', summary: 'Publishes a submitted or unpublished log (Archivists).' },
  'request-changes': { operationId: 'requestLogChanges', summary: 'Sends a submitted log back to its author with a note (Archivists).' },
  reject: { operationId: 'rejectLog', summary: 'Rejects a log, with an optional note (Archivists).' },
  unpublish: { operationId: 'unpublishLog', summary: 'Takes a published log out of the archive and the CSV, with an optional note (Archivists).' },
};
const PROPOSAL_OPERATIONS: Record<ProposalStep, { operationId: string; summary: string }> = {
  accept: { operationId: 'acceptLogProposal', summary: 'Puts the proposed change in the published log (Archivists).' },
  'request-changes': { operationId: 'requestLogProposalChanges', summary: 'Sends a proposed change back to its author with a note (Archivists).' },
  reject: { operationId: 'rejectLogProposal', summary: 'Rejects a proposed change, with an optional note (Archivists).' },
  withdraw: { operationId: 'withdrawLogProposal', summary: 'Takes the caller\'s own proposed change back.' },
};
const keysOf = <Key extends string>(object: Record<Key, unknown>) => Object.keys(object) as Key[];

/** Names what happened to which log, never its text or a note. */
export const audited = (request: FastifyRequest, log: { id: string; status: string }, details: Record<string, unknown> = {}) =>
  setAudit(request, { targetType: 'log', targetId: log.id, details: { status: log.status, ...details } });

/** What a step's request says besides the version. */
export const STEP_BODIES = {
  submit: LogVersionSchema, withdraw: LogVersionSchema, publish: LogPublishSchema,
  'request-changes': LogNoteSchema, reject: LogNoteSchema, unpublish: LogNoteSchema,
} satisfies Record<LogStep, TSchema>;

/** Takes the step that a member or the Admin asks for. */
export function takeStep(request: FastifyRequest, logs: ReturnType<typeof logWorkflow>, step: LogStep) {
  const { version, note, notify = true } = request.body as { version: number; note?: string; notify?: boolean };
  const { log, announced } = logs.take(step, (request.params as { id: string }).id, version, { note, notify });
  audited(request, log, { ...(LOG_STEPS[step].note === 'none' ? {} : { noted: Boolean(note?.trim()) }), ...(step === 'publish' ? { announced } : {}) });
  return { log, notices: [], announced };
}

export function memberLogRoutes(context: AppContext): RouteDefinition[] {
  const logs = ({ member }: FastifyRequest) =>
    logWorkflow(context, { viewer: { kind: 'member', id: member!.id, role: member!.role }, name: member!.displayName });

  return [
    route({
      method: 'GET', url: '/api/member/logs', auth: 'member', writesData: false,
      operationId: 'listManagedLogs', tag: 'writing',
      summary: 'Lists the caller\'s logs and, for Archivists, every log but other members\' drafts, filtered like the archive and by status.',
      schema: { querystring: ManagedLogListQuery, response: { 200: ManagedLogPageSchema } },
      handler: async (request) => {
        const { cursor, limit = PAGE_SIZE, ...raw } = request.query;
        const { items, next, total } = repo.listManagedLogs(context.db, { viewer: logs(request).viewer, filters: checkedFilters(raw), limit, after: decodeCursor(cursor) });
        return { items, nextCursor: next && encodeCursor(next), total };
      },
    }),

    route({
      method: 'GET', url: '/api/member/logs/facets', auth: 'member', writesData: false,
      operationId: 'getManagedLogFacets', tag: 'writing', summary: 'Lists the regions, systems, travellers and civilizations of every log that the caller sees in their list.',
      schema: { response: { 200: LogNamesSchema } },
      handler: async (request) => repo.managedLogNames(context.db, logs(request).viewer),
    }),

    route({
      method: 'GET', url: '/api/member/logs/counts', auth: 'member', writesData: false,
      operationId: 'getLogCounts', tag: 'writing', summary: 'Counts what was sent back to the caller and, for Archivists, what waits for review.',
      schema: { response: { 200: LogCountsSchema } },
      handler: async (request) => repo.logCounts(context.db, logs(request).viewer),
    }),

    route({
      method: 'POST', url: '/api/member/logs', auth: 'member', writesData: true,
      operationId: 'createLog', tag: 'writing', summary: 'Creates a draft of the caller\'s own, which may still lack its title, text, significance and event type.',
      schema: { body: LogCreateSchema, response: { 201: LogResultSchema } },
      handler: async (request, reply) => {
        const { log, notices } = logs(request).create(request.body);
        audited(request, log);
        return reply.status(201).send({ log, notices });
      },
    }),

    route({
      method: 'GET', url: '/api/member/logs/:id', auth: 'member', writesData: false,
      operationId: 'getManagedLog', tag: 'writing', summary: 'Returns a log to its author or an Archivist, with its history, its proposed change and what the caller may do.',
      schema: { params: LogParams, response: { 200: ManagedLogSchema } },
      handler: async (request) => logs(request).get(request.params.id),
    }),

    route({
      method: 'PUT', url: '/api/member/logs/:id', auth: 'member', writesData: true,
      operationId: 'replaceLog', tag: 'writing',
      summary: 'Replaces what a log says: its author until it is published, Archivists while it is not published, Managers also a published one.',
      schema: { params: LogParams, body: LogReplaceSchema, response: { 200: LogResultSchema } },
      handler: async (request) => {
        const { version, draft, ...content } = request.body;
        const { log, notices, changed } = savingDraft(context.db, request.member!.id, draft, () => logs(request).update(request.params.id, version, content));
        audited(request, log, { changed });
        return { log, notices };
      },
    }),

    route({
      method: 'DELETE', url: '/api/member/logs/:id', auth: 'member', writesData: true,
      operationId: 'deleteLog', tag: 'writing', summary: 'Deletes a log for good: its author until it is published, Archivists any log but another member\'s draft.',
      schema: { params: LogParams, querystring: LogVersionQuery, response: { 204: NoContent } },
      handler: async (request, reply) => {
        audited(request, logs(request).remove(request.params.id, request.query.version));
        return reply.status(204).send(null);
      },
    }),

    ...keysOf(LOG_STEPS).map((step) => route({
      method: 'POST', url: `/api/member/logs/:id/${step}`, auth: 'member', writesData: true,
      ...OPERATIONS[step], tag: 'writing',
      schema: { params: LogParams, body: STEP_BODIES[step], response: { 200: LogStepResultSchema } },
      handler: async (request) => takeStep(request, logs(request), step),
    })),

    route({
      method: 'PUT', url: '/api/member/logs/:id/proposal', auth: 'member', writesData: true,
      operationId: 'proposeLogChange', tag: 'writing',
      summary: 'Proposes a change of a published log, or replaces the open one. Everyone reads the log as it is until an Archivist accepts the change.',
      schema: { params: LogParams, body: LogProposalSchema, response: { 200: LogResultSchema } },
      handler: async (request) => {
        const { version, proposalVersion, draft, ...content } = request.body;
        const { log, notices, changed } = savingDraft(context.db, request.member!.id, draft,
          () => logs(request).propose(request.params.id, version, proposalVersion, content));
        audited(request, log, { proposal: 'submitted', changed });
        return { log, notices };
      },
    }),

    ...keysOf(PROPOSAL_STEPS).map((step) => route({
      method: 'POST', url: `/api/member/logs/:id/proposal/${step}`, auth: 'member', writesData: true,
      ...PROPOSAL_OPERATIONS[step], tag: 'writing',
      schema: { params: LogParams, body: PROPOSAL_STEPS[step].note === 'none' ? ProposalVersionSchema : ProposalNoteSchema, response: { 200: LogResultSchema } },
      handler: async (request) => {
        const { proposalVersion, note } = request.body as { proposalVersion: number; note?: string };
        const log = logs(request).decide(step, request.params.id, proposalVersion, note);
        audited(request, log, { proposal: step, ...(PROPOSAL_STEPS[step].note === 'none' ? {} : { noted: Boolean(note?.trim()) }) });
        return { log, notices: [] };
      },
    })),
  ];
}
