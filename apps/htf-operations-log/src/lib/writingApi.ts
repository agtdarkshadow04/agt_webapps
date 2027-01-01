/** Writing and review in the browser. */
import type { FieldError } from '@agt/core/lib/errors';
import { apiRequest } from '@agt/core/lib/client';
import type { DraftRef } from '@agt/core/lib/drafts';
import { filterParams } from './logSearch';
import type { LogFilters } from './logSearch';
import type { LogActionName } from './logRules';
import type { AdminLogPage, LogContent, LogCounts, LogNames, ManagedLogDetails, ManagedLogPage } from './logs';

const LOGS = '/api/member/logs';
/** The dashboard's Operations logs tab, with the review steps only. */
const ADMIN_LOGS = '/api/admin/operations-logs';
const pathOf = (id: string, base = LOGS) => `${base}/${encodeURIComponent(id)}`;

export interface SavedLog { log: ManagedLogDetails; notices: FieldError[] }

export function listManagedLogs(filters: LogFilters, cursor: string | null, signal?: AbortSignal) {
  const params = filterParams(filters);
  if (cursor) params.set('cursor', cursor);
  return apiRequest<ManagedLogPage>(`${LOGS}?${params}`, { signal });
}

export const getManagedLog = (id: string, signal?: AbortSignal) => apiRequest<ManagedLogDetails>(pathOf(id), { signal });
export const getManagedLogNames = (signal?: AbortSignal) => apiRequest<LogNames>(`${LOGS}/facets`, { signal });
export const getLogCounts = (signal?: AbortSignal) => apiRequest<LogCounts>(`${LOGS}/counts`, { signal });

export function listAdminLogs(status: string, cursor: string | null, signal?: AbortSignal) {
  const params = new URLSearchParams({ status, ...(cursor ? { cursor } : {}) });
  return apiRequest<AdminLogPage>(`${ADMIN_LOGS}?${params}`, { signal });
}
export const getAdminLog = (id: string) => apiRequest<ManagedLogDetails>(pathOf(id, ADMIN_LOGS));

export const createLog = (content: LogContent) => apiRequest<SavedLog>(LOGS, { method: 'POST', json: content });
/** Replaces a log. The private draft that the form comes from ends with it. */
export const replaceLog = ({ id, version }: ManagedLogDetails, content: LogContent, draft?: DraftRef) =>
  apiRequest<SavedLog>(pathOf(id), { method: 'PUT', json: { version, draft, ...content } });
export const proposeChange = ({ id, version, proposal }: ManagedLogDetails, content: LogContent, draft?: DraftRef) =>
  apiRequest<SavedLog>(`${pathOf(id)}/proposal`, { method: 'PUT', json: { version, proposalVersion: proposal?.version ?? null, draft, ...content } });

/** The steps that are more than an edit, with the route of each. */
const ROUTES: Record<Exclude<LogActionName, 'edit' | 'revise' | 'delete'>, string> = {
  submit: 'submit', withdraw: 'withdraw', publish: 'publish', requestChanges: 'request-changes', reject: 'reject', unpublish: 'unpublish',
  acceptRevision: 'proposal/accept', requestRevisionChanges: 'proposal/request-changes', rejectRevision: 'proposal/reject', withdrawRevision: 'proposal/withdraw',
};
export type LogStepName = Exclude<LogActionName, 'edit' | 'revise'>;

export interface StepOptions {
  /** Where the step has one. */
  note?: string;
  /** Whether a first publication is announced on Discord. */
  notify?: boolean;
  /** By the installation Admin, in the dashboard. */
  asAdmin?: boolean;
}

/** Takes a step. The log is null once it is gone. */
export async function takeStep({ id, version, proposal }: ManagedLogDetails, step: LogStepName, { note, notify, asAdmin = false }: StepOptions = {}):
  Promise<{ log: ManagedLogDetails | null; announced: boolean }> {
  const path = pathOf(id, asAdmin ? ADMIN_LOGS : LOGS);
  if (step === 'delete') {
    await apiRequest(`${path}?version=${version}`, { method: 'DELETE' });
    return { log: null, announced: false };
  }
  const route = ROUTES[step];
  const json = { ...(route.startsWith('proposal/') ? { proposalVersion: proposal?.version } : { version }), note, notify };
  const { log, announced = false } = await apiRequest<SavedLog & { announced?: boolean }>(`${path}/${route}`, { method: 'POST', json });
  return { log, announced };
}
