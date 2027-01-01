/** What a member may report about a question in the game. The server and the browser both check with it. */
import { coreFieldError } from '@agt/core/lib/errors';
import { errorsOf, lengthOf } from '@agt/core/lib/validation';
import type { FieldError } from './errors';
import type { QuestionType } from './questionTypes';

export const REPORT_REASONS = ['wrong_answer', 'unclear', 'typo', 'outdated', 'answer_should_count', 'other'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
export const REPORT_STATUSES = ['open', 'resolved', 'dismissed'] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

/** Counted in characters. The answer has as many as a player can type. */
export const REPORT_LIMITS = { note: 500, answer: 200, resolutionNote: 500 } as const;

export interface ReportInput {
  reason: string;
  note: string;
  /** What the player typed, only with `answer_should_count`. */
  answer: string;
}

/** A report as the Moderators see it. */
export interface QuestionReport {
  id: string;
  status: ReportStatus;
  reason: ReportReason;
  note: string;
  answer: string;
  /** Null once the member is deleted. */
  reportedBy: string | null;
  createdAt: string;
  /** Of the Moderator who closed it. */
  resolutionNote: string;
  resolvedBy: string | null;
  resolvedAt: string | null;
}

/** Only a typed answer can be one that should have counted. */
export const hasTypedAnswer = (type: QuestionType): boolean => type === 'short_answer' || type === 'fill_blank';

const textError = (field: string, label: string, text: string, max: number, required: boolean): FieldError | null => {
  if (!text) return required ? coreFieldError(field, 'required', label) : null;
  return lengthOf(text) > max ? coreFieldError(field, 'too_long', label, { max }) : null;
};

/** The report as it is stored, and what is wrong with it. */
export function checkReport(raw: ReportInput, type: QuestionType): { report: ReportInput; errors: FieldError[] } {
  const report = { reason: raw.reason, note: raw.note.trim(), answer: raw.answer.trim() };
  const { reason, note, answer } = report;
  const aboutAnswer = reason === 'answer_should_count';
  const known = (REPORT_REASONS as readonly string[]).includes(reason) && (!aboutAnswer || hasTypedAnswer(type));
  return {
    report,
    errors: errorsOf(
      known ? null : coreFieldError('reason', reason ? 'not_allowed' : 'required', 'The reason'),
      textError('note', 'The details', note, REPORT_LIMITS.note, reason === 'other'),
      !aboutAnswer && answer ? coreFieldError('answer', 'not_allowed', 'The answer') : textError('answer', 'The answer', answer, REPORT_LIMITS.answer, aboutAnswer),
    ),
  };
}

export const resolutionNoteError = (note: string): FieldError | null => textError('note', 'The note', note, REPORT_LIMITS.resolutionNote, false);
