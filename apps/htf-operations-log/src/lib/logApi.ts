import { ApiError, apiRequest } from '@agt/core/lib/client';
import { filterParams } from './logSearch';
import type { LogFilters, NamePage } from './logSearch';
import type { LogNames, LogPage, LogStats, NameRecord, OperationsLog, TimelineYear } from './logs';

/** A page of the published logs that the filters let through, the newest start date first. */
export function listLogs(filters: LogFilters, cursor: string | null, signal?: AbortSignal) {
  const params = filterParams(filters);
  if (cursor) params.set('cursor', cursor);
  return apiRequest<LogPage>(params.size > 0 ? `/api/logs?${params}` : '/api/logs', { signal });
}

export const getLog = (id: string, signal?: AbortSignal) => apiRequest<OperationsLog>(`/api/logs/${encodeURIComponent(id)}`, { signal });

/** Null when no published log has the name. */
export async function getNameRecord({ kind, name }: NamePage, signal?: AbortSignal): Promise<NameRecord | null> {
  try {
    return await apiRequest<NameRecord>(`/api/${kind === 'traveller' ? 'travellers' : 'civilizations'}/${encodeURIComponent(name)}`, { signal });
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

export const getLogNames = (signal?: AbortSignal) => apiRequest<LogNames>('/api/logs/facets', { signal });
export const getTimeline = (signal?: AbortSignal) => apiRequest<{ years: TimelineYear[] }>('/api/logs/timeline', { signal });
export const getLogStats = (signal?: AbortSignal) => apiRequest<LogStats>('/api/logs/stats', { signal });
