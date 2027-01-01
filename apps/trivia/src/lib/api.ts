/** Shapes of the API that the server and the browser share, and the members' roles. */
import type { PublicAgtSignIn } from '@agt/agt-sign-in/lib/agtSignIn';
import { roleOrder } from '@agt/core/lib/members';
import type { CorePublicSettings, ImagePublicSettings, MemberPublicSettings } from '@agt/core/lib/publicSettings';
import type { DailyStreak } from './daily';
import type { CorrectAnswer, QuestionType } from './questionTypes';

/** What the public pages know of the settings. */
export interface PublicSettings extends CorePublicSettings, MemberPublicSettings, ImagePublicSettings {
  iam: PublicAgtSignIn;
  /** How many questions a short and a long quiz have. */
  quiz: { shortLength: number; longLength: number };
  /** Ranked mode is on. */
  ranked: boolean;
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

/** A question of the Daily Challenge, with its category. */
export interface DailyQuestion extends PublicQuestion {
  category: { shortName: string; name: string };
}

/** `left_out`: withdrawn before the member answered it. */
export type DailyAnswerStatus = 'pending' | 'answered' | 'left_out';

/** A member's one attempt at the challenge of a day. */
export interface DailyAttempt {
  finished: boolean;
  /** Each question in order: whether it was right, never the answer given. */
  answers: { status: DailyAnswerStatus; correct: boolean }[];
}

export interface Daily {
  /** In UTC, `YYYY-MM-DD`. */
  day: string;
  nextDayAt: string;
  /** Those of a member who has begun are the ones still to answer. */
  questions: DailyQuestion[];
  /** Null for a visitor, and before a member's first answer. */
  attempt: DailyAttempt | null;
  /** Null for a visitor. */
  streak: DailyStreak | null;
}

/** A member's checked answer, and their attempt and streak after it. */
export interface DailyAnswerResult {
  check: AnswerCheck;
  attempt: DailyAttempt;
  streak: DailyStreak;
}

export interface HomeContent {
  featured: { category: PublicCategory; /** By a Moderator; otherwise it is the day's. */ chosen: boolean } | null;
  archive: { questions: number; categories: number; writers: number };
  recentQuestions: { id: string; prompt: string; authorCredit: string | null; approvedAt: string; shortName: string; categoryName: string }[];
  /** Null while the Daily Challenge is off. */
  daily: { questionCount: number; attempt: DailyAttempt | null; streak: DailyStreak | null } | null;
  /** The best of Ranked mode, or null while it is off. */
  board: BoardEntry[] | null;
}

/** A member in the standings of a season. */
export interface Standing {
  displayName: string;
  rating: number;
  runs: number;
  /** In percent. */
  accuracy: number;
}
export interface BoardEntry extends Standing { rank: number }

/** A member's own ranked numbers, of the season now or of the time since the last one. */
export interface MyRanked {
  season: string | null;
  rating: number | null;
  rank: number | null;
  runs: number;
  accuracy: number | null;
  activeRunId: string | null;
  /** They chose to be on the board. */
  onBoard: boolean;
  /** The latest runs, of any season. */
  history: { id: string; forfeited: boolean; score: number; correctCount: number; countedCount: number; finishedAt: string }[];
}

export interface Ranked {
  questionsPerRun: number;
  secondsPerQuestion: number;
  ratingRuns: number;
  /** What the board counts: a season, or the time between two. */
  period: { season: string | null; startsAt: string | null; endsAt: string | null };
  board: BoardEntry[];
  /** Members without enough runs for a rank. */
  provisional: Standing[];
  hallOfFame: { id: string; name: string; startsAt: string; endsAt: string; entries: BoardEntry[] }[];
  /** Null for a visitor. */
  mine: MyRanked | null;
}

/** A question of a ranked run. It has no ID, which could be used to look up its answer. */
export interface RankedQuestion extends Omit<PublicQuestion, 'id' | 'image' | 'authorCredit'> {
  /** From 0. */
  position: number;
  questionCount: number;
  limitMs: number;
  remainingMs: number;
}

export interface RankedTotals {
  score: number;
  correctCount: number;
  countedCount: number;
  averageMs: number | null;
  rating: number;
  /** Null for the first run of a season. */
  ratingChange: number | null;
}

export type RankedStep = { question: RankedQuestion; totals: null } | { question: null; totals: RankedTotals };

/** A finished quiz in a member's history. */
export interface QuizResultRecord {
  id: string;
  categoryId: string | null;
  categoryName: string;
  length: QuizLength;
  score: number;
  total: number;
  percent: number;
  finishedAt: string;
}

/** A member's results in a category. */
export interface CategoryStats {
  categoryId: string;
  shortName: string;
  categoryName: string;
  plays: number;
  bestPercent: number;
  averagePercent: number;
  lastPlayedAt: string;
  /** Of the latest results, the oldest first. */
  recentPercents: number[];
}

export interface MemberStats {
  categories: CategoryStats[];
  /** Null while the Daily Challenge is off. */
  dailyStreak: DailyStreak | null;
  /** Null while Ranked mode is off and they never played it. */
  ranked: MyRanked | null;
}
