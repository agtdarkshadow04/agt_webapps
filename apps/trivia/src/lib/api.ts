/** Shapes of the API that the server and the browser share, and the members' roles. */
import type { PublicAgtSignIn } from '@agt/agt-sign-in/lib/agtSignIn';
import { roleOrder } from '@agt/core/lib/members';
import type { CorePublicSettings, ImagePublicSettings, MemberPublicSettings } from '@agt/core/lib/publicSettings';
import type { CorrectAnswer, QuestionType } from './questionTypes';

/** What the public pages know of the settings. */
export interface PublicSettings extends CorePublicSettings, MemberPublicSettings, ImagePublicSettings {
  iam: PublicAgtSignIn;
  /** How many questions a short and a long quiz have. */
  quiz: { shortLength: number; longLength: number };
}

/** Least powerful first: Players play, Editors also write questions, Moderators also review them and manage the categories. */
export const MEMBER_ROLES = ['Player', 'Editor', 'Moderator'] as const;

declare module '@agt/core/lib/members' {
  interface AppMembers { role: (typeof MEMBER_ROLES)[number] }
}

/** Whether `role` is `minimum` or more powerful. */
export const roleAtLeast = roleOrder(MEMBER_ROLES);

/** An image on this site, and what it shows. */
export interface Picture { url: string; alt: string }

export interface PublicCategory {
  id: string;
  /** In the address of its page. */
  shortName: string;
  name: string;
  description: string;
  /** Lower comes first. */
  priority: number;
  /** Approved questions: what a quiz can draw from. */
  questionCount: number;
  cover: Picture | null;
}

export type QuizLength = 'short' | 'long' | 'all';

/** A question as a player gets it: without its answer. */
export interface PublicQuestion {
  id: string;
  type: QuestionType;
  prompt: string;
  /** Choices, True and False, items to put in order, or the left-hand items to match; empty for typed answers. */
  choices: { id: string; text: string }[];
  /** The right-hand items to match. */
  matches: { id: string; text: string }[];
  /** A number's unit, or empty. */
  unit: string;
  /** More than one choice is correct. */
  multiAnswer: boolean;
  image: Picture | null;
  authorCredit: string | null;
}

/** An answer that the server has checked, and the correct one. */
export interface AnswerCheck extends CorrectAnswer {
  questionId: string;
  correct: boolean;
  /** Markdown, or empty. It only comes with the check, so it gives nothing away. */
  explanation: string;
  /** An address, or empty. */
  sourceUrl: string;
}

/** The server's signature of a quiz it has drawn. */
export interface QuizAttempt { id: string; token: string; expiresAt: string }

export interface PublicQuiz {
  category: PublicCategory;
  length: QuizLength;
  questions: PublicQuestion[];
  attempt: QuizAttempt;
}
