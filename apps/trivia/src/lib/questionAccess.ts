/** Who may do what with a question. The server enforces it; the pages only offer what is allowed. */
import type { MemberRole } from '@agt/core/lib/members';
import { roleAtLeast } from './api';
import { QUESTION_LIMITS } from './questionRules';
import type { QuestionStatus } from './questionRules';
import type { QuestionActionName } from './questions';

export interface QuestionViewer { id: string; role: MemberRole }
interface Question { status: QuestionStatus; createdById: string | null }

/** Editors write questions. */
export const canWrite = ({ role }: Pick<QuestionViewer, 'role'>): boolean => roleAtLeast(role, 'Editor');
/** Moderators review them, and choose who is credited. */
export const isReviewer = ({ role }: Pick<QuestionViewer, 'role'>): boolean => roleAtLeast(role, 'Moderator');

/** Moderators see every question, drafts included, and Editors their own. */
export const canSeeQuestion = (viewer: QuestionViewer, question: Pick<Question, 'createdById'>): boolean =>
  isReviewer(viewer) || (canWrite(viewer) && question.createdById === viewer.id);

const REVIEWER_ACTIONS: Record<QuestionStatus, readonly QuestionActionName[]> = {
  draft: ['edit', 'submit', 'delete'],
  pending: ['edit', 'approve', 'reject', 'delete'],
  approved: ['edit', 'unpublish', 'delete'],
  rejected: ['edit', 'submit', 'delete'],
};
/** With their own questions, until one is approved. */
const WRITER_ACTIONS: Record<QuestionStatus, readonly QuestionActionName[]> = {
  draft: ['edit', 'submit', 'delete'], pending: ['edit', 'delete'], approved: [], rejected: ['edit', 'submit', 'delete'],
};

export const questionActions = (viewer: QuestionViewer, question: Question): QuestionActionName[] =>
  (canSeeQuestion(viewer, question) ? [...(isReviewer(viewer) ? REVIEWER_ACTIONS : WRITER_ACTIONS)[question.status]] : []);

/** A rejected question that is changed is a draft again. An approved one stays in the game. */
export const statusAfterEdit = (status: QuestionStatus): QuestionStatus => (status === 'rejected' ? 'draft' : status);

/** Who a member's question thanks, unless a Moderator says otherwise. */
export const defaultCredit = (displayName: string): string | null =>
  [...displayName.trim()].slice(0, QUESTION_LIMITS.authorCredit.max).join('').trim() || null;
