/** What a category, a question and an answer may hold. The server and the browser both check with it. */
import { lengthOf } from '@agt/core/lib/validation';
import type { FieldError } from './errors';
import type { GradableQuestion } from './grading';
import type { PlayerAnswer, QuestionContentFields, QuestionType } from './questionTypes';

/** The limits of a category, counted in Unicode code points like every text limit. */
export const CATEGORY_LIMITS = {
  shortName: { max: 16 },
  name: { max: 100 },
  description: { max: 300 },
  priority: { min: 0, max: 100 },
} as const;

/** The limits of a question and its choices. */
export const QUESTION_LIMITS = {
  prompt: { max: 300 },
  choices: { min: 2, max: 4 },
  choiceText: { max: 200 },
  /** Short answer and Fill in the blank. */
  acceptedAnswers: { min: 1, max: 10 },
  /** Ordering and Matching. */
  items: { min: 3, max: 6 },
  pairs: { min: 3, max: 6 },
  /** Numeric: the answer and tolerance in absolute value, and the unit's length. */
  numeric: { max: 1e12 },
  unit: { max: 20 },
  authorCredit: { max: 64 },
  reviewNote: { max: 1000 },
  /** The optional explanation (Markdown) and its source link. */
  explanation: { max: 1000 },
  sourceUrl: { max: 500 },
  /** Prompts longer than this get a notice, not an error. */
  promptWords: 15,
} as const;

export const QUESTION_STATUSES = ['draft', 'pending', 'approved', 'rejected'] as const;
export type QuestionStatus = typeof QUESTION_STATUSES[number];

export interface CategoryInput {
  shortName: string;
  name: string;
  description: string;
  priority: number;
}

/** A question as stored: every field set. */
export interface NormalizedQuestion extends QuestionContentFields {
  prompt: string;
  authorCredit: string | null;
  reviewNote: string;
  explanation: string;
  sourceUrl: string;
}

/** The Fill in the blank marker: three or more underscores. */
export const BLANK_MARKER = /_{3,}/g;

/** A Fill in the blank prompt's text before and after its blank, or null when it has not exactly one. */
export function splitBlank(prompt: string): { before: string; after: string } | null {
  const parts = prompt.split(/_{3,}/);
  return parts.length === 2 ? { before: parts[0], after: parts[1] } : null;
}

const fieldError = (field: string, code: FieldError['code'], message: string, params?: FieldError['params']): FieldError => ({ field, code, message, ...(params && { params }) });

/** The answer field each type reads. */
const answerFields: Record<QuestionType, keyof PlayerAnswer> = {
  choice: 'choiceIds',
  true_false: 'choiceIds',
  numeric: 'number',
  short_answer: 'text',
  fill_blank: 'text',
  ordering: 'order',
  matching: 'pairs',
};

/**
 * What is wrong with a player's answer to `question`, as a field error
 * on the answer's own field: a field of another type, a choice, item or pair
 * the question does not have, or one given twice. With `required` (ranked
 * runs), an empty answer is wrong too; otherwise it simply scores nothing.
 */
export function playerAnswerError(question: GradableQuestion, answer: PlayerAnswer, required: boolean): FieldError | null {
  const own = answerFields[question.type];
  const other = (Object.keys(answer) as (keyof PlayerAnswer)[]).find((field) => field !== own && answer[field] !== undefined);
  if (other) return fieldError(other, 'not_allowed', 'This question type does not use it.');
  const ids = (list: readonly string[] | undefined) => (list ?? []).map((id) => id.toLowerCase());
  const has = (choices: readonly { id: string }[], id: string) => choices.some((choice) => choice.id === id);
  const duplicate = (list: readonly string[]) => new Set(list).size !== list.length;
  switch (own) {
    case 'choiceIds': {
      const chosen = ids(answer.choiceIds);
      if (required && !chosen.length) return fieldError(own, 'too_few', 'Choose at least one answer.', { min: 1 });
      if (duplicate(chosen)) return fieldError(own, 'duplicate', 'Each answer is chosen once.');
      return chosen.every((id) => has(question.choices, id)) ? null : fieldError(own, 'not_allowed', 'An answer does not belong to the question.');
    }
    case 'number':
      return required && answer.number === undefined ? fieldError(own, 'required', 'Type a number.') : null;
    case 'text': {
      const text = answer.text ?? '';
      if (required && !text.trim()) return fieldError(own, 'required', 'Type an answer.');
      return lengthOf(text.trim()) > QUESTION_LIMITS.choiceText.max
        ? fieldError(own, 'too_long', `An answer has at most ${QUESTION_LIMITS.choiceText.max} characters.`, { max: QUESTION_LIMITS.choiceText.max })
        : null;
    }
    case 'order': {
      const order = ids(answer.order);
      if (!order.length) return required ? fieldError(own, 'too_few', 'Put every item in order.', { min: question.choices.length }) : null;
      if (duplicate(order)) return fieldError(own, 'duplicate', 'Each item is placed once.');
      return order.length === question.choices.length && order.every((id) => has(question.choices, id))
        ? null
        : fieldError(own, 'not_allowed', 'The order must hold every item of the question.');
    }
    case 'pairs': {
      const pairs = (answer.pairs ?? []).map((pair) => ({ left: pair.leftId.toLowerCase(), right: pair.rightId.toLowerCase() }));
      if (required && pairs.length < question.choices.length) return fieldError(own, 'too_few', 'Match every item.', { min: question.choices.length });
      if (duplicate(pairs.map((pair) => pair.left)) || duplicate(pairs.map((pair) => pair.right))) return fieldError(own, 'duplicate', 'Each item is matched once.');
      return pairs.every((pair) => has(question.choices, pair.left) && has(question.matches, pair.right))
        ? null
        : fieldError(own, 'not_allowed', 'A pair does not belong to the question.');
    }
  }
}
