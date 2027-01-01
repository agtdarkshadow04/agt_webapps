/** The shapes of the app's requests and answers. An answer holds only the fields its schema names. */
import { Type } from '@sinclair/typebox';
import type { TProperties } from '@sinclair/typebox';
import { PublicAgtSignInSchema } from '@agt/agt-sign-in/server/status';
import { NoticeSchema, Nullable, Timestamp, Uuid, errorSchemas } from '@agt/core/server/schemas';
import { ADMIN_ERROR_CODES, ERROR_CODES, FIELD_CODES } from '../src/lib/errors';
import { QUESTION_TYPES } from '../src/lib/questionTypes';
import type { QuestionType } from '../src/lib/questionTypes';

export const { errorResponses } = errorSchemas({ errors: [...ERROR_CODES, ...ADMIN_ERROR_CODES], fields: FIELD_CODES });

const object = <T extends TProperties>(properties: T, description?: string) =>
  Type.Object(properties, { additionalProperties: false, ...(description && { description }) });

/** What the app adds to the public settings. */
export const PUBLIC_SETTINGS = {
  iam: PublicAgtSignInSchema,
  quiz: object({ shortLength: Type.Integer(), longLength: Type.Integer() }, 'How many questions a short and a long quiz have.'),
  ranked: Type.Boolean({ description: 'Whether Ranked mode is on.' }),
};

const ImageSchema = Nullable(object({ url: Type.String({ description: 'On this site.' }), alt: Type.String({ description: 'What it shows, for players who cannot see it.' }) }));

export const CategorySchema = object({
  id: Uuid,
  shortName: Type.String({ description: 'Letters, digits and `-`, as in the address of its page, `?category=`.' }),
  name: Type.String(),
  description: Type.String(),
  priority: Type.Integer({ description: 'Lower comes first, then by name.' }),
  questionCount: Type.Integer({ description: 'Approved questions: what a quiz can draw from.' }),
  cover: ImageSchema,
});
export const CategoryListSchema = Type.Object({
  items: Type.Array(CategorySchema),
  nextCursor: Type.Null({ description: 'There is always one page.' }),
});
export const CategoryParams = Type.Object({ id: Type.String({ maxLength: 64 }) });

const QuizLengthSchema = Type.Union([Type.Literal('short'), Type.Literal('long'), Type.Literal('all')], {
  description: 'As many questions as the settings say for a `short` or `long` quiz, or `all`.',
});
export const QuizQuery = object({ length: QuizLengthSchema });

const QuestionTypeSchema = Type.Unsafe<QuestionType>(Type.Union(QUESTION_TYPES.map((type) => Type.Literal(type))));
const ItemRef = object({ id: Uuid, text: Type.String() });
const PairIds = (description: string) => object({ leftId: Type.String({ maxLength: 64 }), rightId: Type.String({ maxLength: 64 }) }, description);

/** A player's answer, whatever the question's type: only the field of its type counts, and a missing one is wrong. */
const playerAnswerFields = {
  choiceIds: Type.Optional(Type.Array(Type.String({ maxLength: 64 }), { maxItems: 4, description: '`choice` and `true_false`: the chosen answers.' })),
  number: Type.Optional(Type.Number({ description: '`numeric`: the number typed.' })),
  text: Type.Optional(Type.String({ maxLength: 800, description: '`short_answer` and `fill_blank`: the answer typed.' })),
  order: Type.Optional(Type.Array(Type.String({ maxLength: 64 }), { maxItems: 10, description: '`ordering`: every item ID, in the player\'s order.' })),
  pairs: Type.Optional(Type.Array(PairIds('A left-hand item and the right-hand item the player matched it with.'), { maxItems: 10, description: '`matching`.' })),
};

/** The correct answer of any type, once the player has answered; fields of other types are empty. */
const correctAnswerFields = {
  correctChoiceIds: Type.Array(Uuid, { description: '`choice` and `true_false`: the correct answers.' }),
  correctOrder: Type.Array(Uuid, { description: '`ordering`: the item IDs in the right order.' }),
  correctPairs: Type.Array(object({ leftId: Uuid, rightId: Uuid }), { description: '`matching`: each left-hand item with its right-hand one.' }),
  correctNumber: Nullable(Type.Number({ description: '`numeric`: the answer.' })),
  tolerance: Nullable(Type.Number({ description: '`numeric`: how far from `correctNumber` an answer still counts.' })),
  acceptedAnswers: Type.Array(Type.String(), { description: '`short_answer` and `fill_blank`: the answers that count.' }),
};

const askedFields = {
  type: QuestionTypeSchema,
  prompt: Type.String(),
  choices: Type.Array(ItemRef, { description: 'Choices in random order; True and False; items to put in order, never already in the right one; or the left-hand items to match. Empty for typed answers.' }),
  matches: Type.Array(ItemRef, { description: '`matching`: the right-hand items in random order.' }),
  unit: Type.String({ description: '`numeric`: the unit, or empty.' }),
  multiAnswer: Type.Boolean({ description: 'Whether more than one choice is correct.' }),
};

export const QuestionSchema = object({
  id: Uuid,
  ...askedFields,
  image: ImageSchema,
  authorCredit: Nullable(Type.String({ description: 'Who submitted it.' })),
}, 'An approved question, without its answer.');

export const QuizSchema = object({
  category: CategorySchema,
  length: QuizLengthSchema,
  questions: Type.Array(QuestionSchema),
  attempt: object({
    id: Uuid,
    token: Type.String({ description: 'Signed by the server; `checkQuizAnswer` needs it.' }),
    expiresAt: Timestamp,
  }),
});

export const AnswerCheckBody = object({
  attemptToken: Type.String({ maxLength: 1024, description: 'The `attempt.token` of the quiz being played.' }),
  questionId: Type.String({ maxLength: 64, description: 'A question of that quiz.' }),
  answer: object(playerAnswerFields, 'The player\'s answer, in the field of the question\'s type; a missing or empty one counts as wrong. Another type\'s field, or a choice the question does not have or given twice, is `400 validation_failed`.'),
});

export const AnswerCheckSchema = object({
  questionId: Uuid,
  correct: Type.Boolean({ description: 'Whether the answer was right.' }),
  ...correctAnswerFields,
  explanation: Type.String({ description: 'The "Did you know?" explanation, Markdown as written; empty for none. Only here, once the answer is checked, never in the quiz draw or a ranked run.' }),
  sourceUrl: Type.String({ description: 'An `http:` or `https:` link to the explanation\'s source; empty for none.' }),
}, 'One practice answer checked on the server. Nothing is stored.');

const Percent = Type.Integer({ minimum: 0, maximum: 100, description: 'Rounded; 100 only for a perfect score, and 0 only for none right.' });
const DailyDay = Type.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}$', description: 'The day in UTC.' });
const CategoryRef = { shortName: Type.String(), name: Type.String() };

const DailyStreakSchema = object({
  current: Type.Integer({ description: 'Up to today, or up to yesterday while the challenge of today can still be finished.' }),
  best: Type.Integer({ description: 'The longest ever.' }),
}, 'Days in a row on which the member finished the challenge.');

const DailyAttemptSchema = object({
  finished: Type.Boolean(),
  answers: Type.Array(object({
    status: Type.Union([Type.Literal('pending'), Type.Literal('answered'), Type.Literal('left_out')], { description: '`left_out`: withdrawn before the member answered it.' }),
    correct: Type.Boolean({ description: 'False until it is answered.' }),
  }), { description: 'The questions of the attempt in order. The answers given are not kept.' }),
});
const DailyProgress = {
  attempt: Nullable(DailyAttemptSchema),
  streak: Nullable(DailyStreakSchema),
};

export const DailySchema = object({
  day: DailyDay,
  nextDayAt: Timestamp,
  questions: Type.Array(object({ ...QuestionSchema.properties, category: object(CategoryRef) })),
  ...DailyProgress,
}, '`attempt` is null before the first answer, and both it and `streak` for a visitor.');

export const DailyAnswerBody = object({ day: DailyDay, questionId: Type.String({ maxLength: 64 }), answer: AnswerCheckBody.properties.answer });
export const DailyAnswerResultSchema = object({ check: AnswerCheckSchema, attempt: DailyAttemptSchema, streak: DailyStreakSchema });

const standingFields = {
  displayName: Type.String(),
  rating: Type.Integer({ description: 'The average score of their latest `ratingRuns` runs of the season.' }),
  runs: Type.Integer({ description: 'All of the season.' }),
  accuracy: Percent,
};
const BoardSchema = Type.Array(object({ rank: Type.Integer(), ...standingFields }), { description: 'The best first.' });

const MyRankedSchema = object({
  season: Nullable(Type.String({ description: 'The name of the season now. The rating, rank, runs and accuracy are of it, or of the time since the last one.' })),
  rating: Nullable(Type.Integer()),
  rank: Nullable(Type.Integer({ description: 'On the board. Null without enough runs, and for a member who is not on it.' })),
  runs: Type.Integer(),
  accuracy: Nullable(Percent),
  activeRunId: Nullable(Uuid),
  onBoard: Type.Boolean({ description: 'The member chose to be on the board.' }),
  history: Type.Array(object({
    id: Uuid, forfeited: Type.Boolean({ description: 'The member began another one.' }), score: Type.Integer(),
    correctCount: Type.Integer(), countedCount: Type.Integer({ description: 'Questions that were not withdrawn during the run.' }), finishedAt: Timestamp,
  }), { description: 'The latest 20 runs, of any season.' }),
});

export const RankedSchema = object({
  questionsPerRun: Type.Integer(),
  secondsPerQuestion: Type.Integer({ description: 'To choose an answer. Typing a number gets half as much again, and other answers twice as much.' }),
  ratingRuns: Type.Integer(),
  period: object({
    season: Nullable(Type.String({ description: 'Its name; null between two seasons.' })),
    startsAt: Nullable(Timestamp),
    endsAt: Nullable(Timestamp),
  }, 'What the board counts: the season, or the time between two.'),
  board: BoardSchema,
  provisional: Type.Array(object(standingFields), { description: 'Members with fewer than 3 runs, who have no rank yet.' }),
  hallOfFame: Type.Array(object({ id: Uuid, name: Type.String(), startsAt: Timestamp, endsAt: Timestamp, entries: BoardSchema }), {
    description: 'The best places of each season that has ended, the latest first. The place of a member who is no longer on the board is missing.',
  }),
  mine: Nullable(MyRankedSchema),
}, '`mine` is null for a visitor.');

export const OnBoardBody = object({ onBoard: MyRankedSchema.properties.onBoard });
export const RunParams = Type.Object({ id: Type.String({ maxLength: 64 }) });
export const RankedRunCreatedSchema = object({ run: object({ id: Uuid, questionCount: Type.Integer() }), notices: Type.Array(NoticeSchema) });
const Position = Type.Integer({ minimum: 0, description: 'The place of the question in the run, from 0.' });
export const RankedStepSchema = object({
  question: Nullable(object({
    ...askedFields,
    position: Position,
    questionCount: Type.Integer(),
    limitMs: Type.Integer({ description: 'The time for this question.' }),
    remainingMs: Type.Integer({ description: 'What is left of it.' }),
  })),
  totals: Nullable(object({
    score: Type.Integer(),
    correctCount: Type.Integer(),
    countedCount: Type.Integer({ description: 'Questions that were not withdrawn during the run.' }),
    averageMs: Nullable(Type.Integer({ description: 'Of the answers given in time.' })),
    rating: Type.Integer({ description: 'After this run.' }),
    ratingChange: Nullable(Type.Integer({ description: 'Null for the first run of the season.' })),
  })),
}, 'Either the question or, once the run has ended, its totals.');
export const RankedAnswerBody = object({ position: Position, answer: AnswerCheckBody.properties.answer });
export const RankedAnswerResultSchema = object({ late: Type.Boolean({ description: 'It came after the time was up, and earns nothing.' }) });

export const HomeSchema = object({
  featured: Nullable(object({
    category: CategorySchema,
    chosen: Type.Boolean({ description: 'A Moderator chose it. Otherwise it is another one each day.' }),
  })),
  archive: object({
    questions: Type.Integer({ description: 'Approved ones.' }),
    categories: Type.Integer({ description: 'Those with approved questions.' }),
    writers: Type.Integer({ description: 'Members and credited authors with an approved question.' }),
  }),
  recentQuestions: Type.Array(object({
    id: Uuid, prompt: Type.String(), authorCredit: Nullable(Type.String()), approvedAt: Timestamp, shortName: Type.String(), categoryName: Type.String(),
  }), { description: 'The questions approved last, without choices or answers.' }),
  daily: Nullable(object({ questionCount: Type.Integer(), ...DailyProgress }, 'Null while the Daily Challenge is off.')),
  board: Nullable(Type.Array(BoardSchema.items, { description: 'The best 3 of Ranked mode; null while it is off.' })),
});

const ResultSchema = object({
  id: Uuid,
  categoryId: Nullable(Uuid),
  categoryName: Type.String({ description: 'As it was when the quiz was played.' }),
  length: QuizLengthSchema,
  score: Type.Integer({ description: 'Right answers.' }),
  total: Type.Integer({ description: 'Questions that count.' }),
  percent: Percent,
  finishedAt: Timestamp,
});
export const ResultCreateBody = object({
  attemptToken: AnswerCheckBody.properties.attemptToken,
  answers: Type.Array(object({ questionId: Type.String({ maxLength: 64 }), answer: AnswerCheckBody.properties.answer }), { maxItems: 5000 }),
});
export const ResultCreatedSchema = object({
  result: ResultSchema,
  skipped: Type.Integer({ description: 'Questions that were withdrawn meanwhile, and do not count.' }),
  notices: Type.Array(NoticeSchema),
});
export const ResultPageSchema = object({ items: Type.Array(ResultSchema), nextCursor: Nullable(Type.String()) });
export const ResultListQuery = object({
  cursor: Type.Optional(Type.String({ maxLength: 512 })),
  limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 100, description: 'Defaults to 20.' })),
  categoryId: Type.Optional(Type.String({ maxLength: 64 })),
});

export const MemberStatsSchema = object({
  categories: Type.Array(object({
    categoryId: Uuid,
    shortName: Type.String(),
    categoryName: Type.String(),
    plays: Type.Integer(),
    bestPercent: Percent,
    averagePercent: Percent,
    lastPlayedAt: Timestamp,
    recentPercents: Type.Array(Percent, { description: 'Of the latest results, at most 10, the oldest first.' }),
  })),
  dailyStreak: Nullable(DailyStreakSchema),
  ranked: Nullable(MyRankedSchema),
});
