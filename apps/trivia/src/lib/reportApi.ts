/** Reports in the browser. */
import { apiRequest } from '@agt/core/lib/client';
import type { QuestionReport, ReportInput } from './reports';

export const sendReport = (questionId: string, report: ReportInput) =>
  apiRequest<unknown>(`/api/member/questions/${encodeURIComponent(questionId)}/reports`, { method: 'POST', json: report });

export type ReportStep = 'resolve' | 'dismiss';
export const closeReport = ({ id }: QuestionReport, step: ReportStep, note: string) =>
  apiRequest<{ report: QuestionReport }>(`/api/member/reports/${encodeURIComponent(id)}/${step}`, { method: 'POST', json: { note } });
