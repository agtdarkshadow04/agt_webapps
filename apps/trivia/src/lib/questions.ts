/** A question as its writer and the Moderators work on it, with its correct answer. */
import type { QuestionStatus } from './questionRules';
import type { QuestionContentFields } from './questionTypes';
import type { QuestionReport } from './reports';

/** What a writer decides. A list has one entry for each choice, item or pair; the fields of other types are empty. */
export interface QuestionContent extends QuestionContentFields {
  categoryId: string;
  prompt: string;
  /** Markdown, or empty. */
  explanation: string;
  /** Empty for none. */
  sourceUrl: string;
  imageId: string | null;
  /** What the image shows; empty without one. */
  imageAlt: string;
  /** "Submitted by", or null for nobody. */
  authorCredit: string | null;
}

/** As it is sent. Only Moderators choose the credit: for everyone else it is left out. */
export type QuestionInput = Omit<QuestionContent, 'authorCredit'> & { authorCredit?: string | null };

export type QuestionActionName = 'edit' | 'submit' | 'approve' | 'reject' | 'unpublish' | 'delete';

export interface ManagedQuestion extends QuestionContent {
  id: string;
  status: QuestionStatus;
  version: number;
  categoryName: string;
  imageUrl: string | null;
  /** Null once the member is deleted, and for a question that nobody here wrote. */
  createdById: string | null;
  createdBy: string | null;
  /** Of the Moderator who rejected it last; empty once it is approved. */
  reviewNote: string;
  approvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** What the history of a question can say. An author's own changes are not in it. */
export const QUESTION_EVENTS = ['created', 'submitted', 'approved', 'rejected', 'unpublished', 'edited'] as const;
export type QuestionEventName = (typeof QUESTION_EVENTS)[number];
export interface QuestionEvent { id: string; action: QuestionEventName; actorName: string; note: string; createdAt: string }

export interface ManagedQuestionDetails extends ManagedQuestion {
  /** The oldest first. */
  events: QuestionEvent[];
  /** The open ones first, then the last closed. Empty for whoever does not review. */
  reports: QuestionReport[];
  /** What the reader may do with it now. */
  actions: QuestionActionName[];
}

export interface QuestionCounts {
  /** The member's own that a Moderator sent back. */
  rejected: number;
  /** Everyone's that wait for review; null for whoever does not review. */
  pending: number | null;
  /** Questions with an open report; null for whoever does not review. */
  reported: number | null;
}
