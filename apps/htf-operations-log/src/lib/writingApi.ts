/** Writing and review in the browser. */
import type { FieldError } from '@agt/core/lib/errors';
import { apiRequest } from '@agt/core/lib/client';
import { filterParams } from './logSearch';
import type { LogFilters } from './logSearch';
import type { LogActionName } from './logRules';
import type { LogContent, LogCounts, LogNames, ManagedLogDetails, ManagedLogPage } from './logs';

const LOGS = '/api/member/logs';
const pathOf = (id: string) => `${LOGS}/${encodeURIComponent(id)}`;

export interface SavedLog { log: ManagedLogDetails; notices: FieldError[] }

export function listManagedLogs(filters: LogFilters, cursor: string | null, signal?: AbortSignal) {
  const params = filterParams(filters);
  if (cursor) params.set('cursor', cursor);
  return apiRequest<ManagedLogPage>(`${LOGS}?${params}`, { signal });
}

export const getManagedLog = (id: string, signal?: AbortSignal) => apiRequest<ManagedLogDetails>(pathOf(id), { signal });
export const getManagedLogNames = (signal?: AbortSignal) => apiRequest<LogNames>(`${LOGS}/facets`, { signal });
export const getLogCounts = (signal?: AbortSignal) => apiRequest<LogCounts>(`${LOGS}/counts`, { signal });

export const createLog = (content: LogContent) => apiRequest<SavedLog>(LOGS, { method: 'POST', json: content });
export const replaceLog = ({ id, version }: ManagedLogDetails, content: LogContent) =>
  apiRequest<SavedLog>(pathOf(id), { method: 'PUT', json: { version, ...content } });
export const proposeChange = ({ id, version, proposal }: ManagedLogDetails, content: LogContent) =>
  apiRequest<SavedLog>(`${pathOf(id)}/proposal`, { method: 'PUT', json: { version, proposalVersion: proposal?.version ?? null, ...content } });

/** The steps that are more than an edit, with the route of each. */
const ROUTES: Record<Exclude<LogActionName, 'edit' | 'revise' | 'delete'>, string> = {
  submit: 'submit', withdraw: 'withdraw', publish: 'publish', requestChanges: 'request-changes', reject: 'reject', unpublish: 'unpublish',
  acceptRevision: 'proposal/accept', requestRevisionChanges: 'proposal/request-changes', rejectRevision: 'proposal/reject', withdrawRevision: 'proposal/withdraw',
};
export type LogStepName = Exclude<LogActionName, 'edit' | 'revise'>;

/** Takes a step, with a note where it has one. Null when the log is gone. */
export async function takeStep({ id, version, proposal }: ManagedLogDetails, step: LogStepName, note?: string): Promise<ManagedLogDetails | null> {
  if (step === 'delete') {
    await apiRequest(`${pathOf(id)}?version=${version}`, { method: 'DELETE' });
    return null;
  }
  const route = ROUTES[step];
  const json = { ...(route.startsWith('proposal/') ? { proposalVersion: proposal?.version } : { version }), ...(note === undefined ? {} : { note }) };
  return (await apiRequest<SavedLog>(`${pathOf(id)}/${route}`, { method: 'POST', json })).log;
}
