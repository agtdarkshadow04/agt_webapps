import { apiRequest } from '@agt/core/lib/client';
import type { LogPage, OperationsLog } from './logs';

/** A page of published logs, the newest start date first. */
export const listLogs = (cursor: string | null, signal?: AbortSignal) =>
  apiRequest<LogPage>(cursor ? `/api/logs?cursor=${encodeURIComponent(cursor)}` : '/api/logs', { signal });

export const getLog = (id: string, signal?: AbortSignal) => apiRequest<OperationsLog>(`/api/logs/${encodeURIComponent(id)}`, { signal });
