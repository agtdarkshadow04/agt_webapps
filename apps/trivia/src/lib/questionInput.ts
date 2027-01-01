/** The checks of a question as its writer sends it, for the form and the server. */
import { CORE_FIELD_CODES, coreFieldError } from '@agt/core/lib/errors';
import type { ErrorParams } from '@agt/core/lib/errors';
import { IMAGE_ALT_MAX } from '@agt/core/lib/uploads';
import { errorsOf, lengthOf, nameKey } from '@agt/core/lib/validation';
import { safeHttpUrl } from '@agt/core/lib/urls';
import { normalizeTypedAnswer } from './answerMatching';
import type { FieldError } from './errors';
import { QUESTION_LIMITS, splitBlank } from './questionRules';
import type { QuestionContentFields, QuestionType } from './questionTypes';
import type { QuestionContent, QuestionInput } from './questions';

/** In errors. A list's entry has the name of its list. */
const LABELS: Record<string, string> = {
  categoryId: 'The category', prompt: 'The question', type: 'The type', choices: 'The answer', isTrue: 'Whether the statement is true', numeric: 'The number',
  acceptedAnswers: 'The accepted answer', items: 'The item', pairs: 'The pair', explanation: 'The explanation', sourceUrl: 'The source link',
  imageId: 'The image', imageAlt: 'The image description', authorCredit: 'The credit', note: 'The note',
};

/** The texts of the codes that the core does not have. */
const MESSAGES = {
  too_few: 'The question needs more of these.',
  correct_choice_required: 'Mark at least one answer as correct.',
  too_many_words: 'Questions read best when they are short.',
  recommended: 'It is optional, but players learn more from one.',
} as const;
type OwnCode = keyof typeof MESSAGES;
type CoreCode = (typeof CORE_FIELD_CODES)[number];

export const questionError = (field: string, code: CoreCode | OwnCode, params?: ErrorParams): FieldError => (code in MESSAGES
  ? { field, code: code as OwnCode, message: MESSAGES[code as OwnCode], ...(params && { params }) }
  : coreFieldError(field, code as CoreCode, LABELS[field.split('.')[0]] ?? field, params));

const textError = (field: string, text: string, max: number, required = true): FieldError | null => {
  if (!text.trim()) return required ? questionError(field, 'required') : null;
  return lengthOf(text) > max ? questionError(field, 'too_long', { max }) : null;
};

const countErrors = (field: string, count: number, { min, max }: { min: number; max: number }): FieldError[] => errorsOf(
  count < min ? questionError(field, 'too_few', { min }) : null,
  count > max ? questionError(field, 'too_many', { max }) : null,
);

/** Every text is there, is not too long, and differs from those before it as `keyOf` compares them. */
const listErrors = (texts: readonly string[], fieldOf: (index: number) => string, keyOf = nameKey): FieldError[] => errorsOf(
  ...texts.map((text, index) => textError(fieldOf(index), text, QUESTION_LIMITS.choiceText.max)
    ?? (texts.slice(0, index).some((earlier) => keyOf(earlier) === keyOf(text)) ? questionError(fieldOf(index), 'duplicate') : null)),
);

function numberError(field: string, value: number, min: number): FieldError | null {
  const { max } = QUESTION_LIMITS.numeric;
  if (!Number.isFinite(value)) return questionError(field, 'required');
  return value < min || value > max ? questionError(field, 'out_of_range', { min, max }) : null;
}

/** The one field that each type fills in. */
const OWN_FIELD = {
  choice: 'choices', true_false: 'isTrue', numeric: 'numeric', short_answer: 'acceptedAnswers', fill_blank: 'acceptedAnswers', ordering: 'items', matching: 'pairs',
} as const satisfies Record<QuestionType, keyof QuestionContentFields>;
const OWN_FIELDS = [...new Set(Object.values(OWN_FIELD))];

const isSet = (value: unknown): boolean => (Array.isArray(value) ? value.length > 0 : value !== null);

function contentErrors(question: QuestionContent): FieldError[] {
  const { type, choices, isTrue, numeric, acceptedAnswers, items, pairs, prompt } = question;
  switch (type) {
    case 'choice': return [
      ...countErrors('choices', choices.length, QUESTION_LIMITS.choices),
      ...listErrors(choices.map(({ text }) => text), (index) => `choices.${index}`),
      ...(choices.some(({ isCorrect }) => isCorrect) ? [] : [questionError('choices', 'correct_choice_required')]),
    ];
    case 'true_false': return isTrue === null ? [questionError('isTrue', 'required')] : [];
    case 'numeric': return numeric === null ? [questionError('numeric.answer', 'required')] : errorsOf(
      numberError('numeric.answer', numeric.answer, -QUESTION_LIMITS.numeric.max),
      numberError('numeric.tolerance', numeric.tolerance, 0),
      textError('numeric.unit', numeric.unit, QUESTION_LIMITS.unit.max, false),
    );
    case 'short_answer':
    case 'fill_blank': return [
      ...countErrors('acceptedAnswers', acceptedAnswers.length, QUESTION_LIMITS.acceptedAnswers),
      // Compared as the players' answers are: one without a letter or a digit would never match.
      ...listErrors(acceptedAnswers, (index) => `acceptedAnswers.${index}`, (text) => normalizeTypedAnswer(text) || text),
      ...acceptedAnswers.flatMap((answer, index) => (answer && !normalizeTypedAnswer(answer) ? [questionError(`acceptedAnswers.${index}`, 'invalid_format')] : [])),
      ...(type === 'fill_blank' && prompt && !splitBlank(prompt) ? [questionError('prompt', 'invalid_format')] : []),
    ];
    case 'ordering': return [...countErrors('items', items.length, QUESTION_LIMITS.items), ...listErrors(items, (index) => `items.${index}`)];
    case 'matching': return [
      ...countErrors('pairs', pairs.length, QUESTION_LIMITS.pairs),
      ...listErrors(pairs.map(({ left }) => left), (index) => `pairs.${index}.left`),
      ...listErrors(pairs.map(({ right }) => right), (index) => `pairs.${index}.right`),
    ];
  }
}

/** The question as it is stored, and what is wrong with it. Whether its category and image exist, the server adds. */
export function checkQuestion(raw: QuestionInput): { question: QuestionContent; errors: FieldError[] } {
  const question: QuestionContent = {
    categoryId: raw.categoryId.trim().toLowerCase(),
    prompt: raw.prompt.trim(),
    type: raw.type,
    choices: raw.choices.map(({ text, isCorrect }) => ({ text: text.trim(), isCorrect })),
    isTrue: raw.isTrue,
    numeric: raw.numeric && { ...raw.numeric, unit: raw.numeric.unit.trim() },
    acceptedAnswers: raw.acceptedAnswers.map((answer) => answer.trim()),
    items: raw.items.map((item) => item.trim()),
    pairs: raw.pairs.map(({ left, right }) => ({ left: left.trim(), right: right.trim() })),
    // Spaces at the start can mean something in Markdown.
    explanation: raw.explanation.trim() ? raw.explanation.trimEnd() : '',
    sourceUrl: raw.sourceUrl.trim(),
    imageId: raw.imageId && raw.imageId.toLowerCase(),
    imageAlt: raw.imageId ? raw.imageAlt.trim() : '',
    authorCredit: raw.authorCredit?.trim() || null,
  };
  const { prompt, type, explanation, sourceUrl, imageId, imageAlt, authorCredit } = question;
  return {
    question,
    errors: [
      ...errorsOf(
        question.categoryId ? null : questionError('categoryId', 'required'),
        textError('prompt', prompt, QUESTION_LIMITS.prompt.max),
      ),
      ...contentErrors(question),
      ...OWN_FIELDS.filter((field) => field !== OWN_FIELD[type] && isSet(question[field])).map((field) => questionError(field, 'not_allowed')),
      ...errorsOf(
        textError('explanation', explanation, QUESTION_LIMITS.explanation.max, false),
        textError('sourceUrl', sourceUrl, QUESTION_LIMITS.sourceUrl.max, false) ?? (sourceUrl && !safeHttpUrl(sourceUrl) ? questionError('sourceUrl', 'invalid_url') : null),
        imageId ? textError('imageAlt', imageAlt, IMAGE_ALT_MAX) : null,
        textError('authorCredit', authorCredit ?? '', QUESTION_LIMITS.authorCredit.max, false),
      ),
    ],
  };
}

/** What the writer may want to look at again. It does not keep them from saving. */
export function questionNotices({ prompt, explanation }: Pick<QuestionContent, 'prompt' | 'explanation'>): FieldError[] {
  const count = prompt.split(/\s+/).filter(Boolean).length;
  const max = QUESTION_LIMITS.promptWords;
  return errorsOf(
    count > max ? questionError('prompt', 'too_many_words', { max, count }) : null,
    explanation ? null : questionError('explanation', 'recommended'),
  );
}

/** A Moderator's note to the writer of a question that they reject. */
export const noteError = (note: string): FieldError | null => textError('note', note, QUESTION_LIMITS.reviewNote.max);

const COMPARED = ['categoryId', 'prompt', 'type', ...OWN_FIELDS, 'explanation', 'sourceUrl', 'imageId', 'imageAlt', 'authorCredit'] as const satisfies readonly (keyof QuestionContent)[];

/** The names of the fields that differ. */
export const changedQuestionFields = (before: QuestionContent, after: QuestionContent): string[] =>
  COMPARED.filter((field) => JSON.stringify(before[field]) !== JSON.stringify(after[field]));
