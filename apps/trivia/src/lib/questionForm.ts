/** The state of the question form. It keeps the fields of every type while the writer tries them; only those of the chosen type are sent. */
import type { FieldError } from './errors';
import { numberInputText, parseNumberInput } from './numberInput';
import { checkQuestion, questionError } from './questionInput';
import type { MatchingPair, QuestionType } from './questionTypes';
import type { QuestionContent, QuestionInput } from './questions';

export interface QuestionForm {
  categoryId: string;
  prompt: string;
  type: QuestionType;
  choices: { text: string; isCorrect: boolean }[];
  isTrue: boolean;
  /** Numbers as they are typed, in the writer's notation. */
  answer: string;
  tolerance: string;
  unit: string;
  acceptedAnswers: string[];
  items: string[];
  pairs: MatchingPair[];
  explanation: string;
  sourceUrl: string;
  image: { id: string; url: string } | null;
  imageAlt: string;
  authorCredit: string;
}

export const EMPTY_PAIR: MatchingPair = { left: '', right: '' };

export const emptyForm = (authorCredit = ''): QuestionForm => ({
  categoryId: '', prompt: '', type: 'choice', choices: [{ text: '', isCorrect: true }, { text: '', isCorrect: false }], isTrue: true,
  answer: '', tolerance: '', unit: '', acceptedAnswers: [''], items: ['', '', ''], pairs: [EMPTY_PAIR, EMPTY_PAIR, EMPTY_PAIR],
  explanation: '', sourceUrl: '', image: null, imageAlt: '', authorCredit,
});

/** `decimal` is the decimal separator of the writer's language. */
export function formOf(question: QuestionContent & { imageUrl: string | null }, decimal: string): QuestionForm {
  const empty = emptyForm(question.authorCredit ?? '');
  const filled = <T>(list: T[], otherwise: T[]) => (list.length > 0 ? list : otherwise);
  const { numeric, imageId, imageUrl } = question;
  return {
    categoryId: question.categoryId, prompt: question.prompt, type: question.type,
    choices: filled(question.type === 'choice' ? question.choices : [], empty.choices),
    isTrue: question.isTrue ?? true,
    answer: numeric ? numberInputText(numeric.answer, decimal) : '', tolerance: numeric?.tolerance ? numberInputText(numeric.tolerance, decimal) : '', unit: numeric?.unit ?? '',
    acceptedAnswers: filled(question.acceptedAnswers, empty.acceptedAnswers), items: filled(question.items, empty.items), pairs: filled(question.pairs, empty.pairs),
    explanation: question.explanation, sourceUrl: question.sourceUrl,
    image: imageId && imageUrl ? { id: imageId, url: imageUrl } : null, imageAlt: question.imageAlt, authorCredit: empty.authorCredit,
  };
}

/** What the form says, as it is sent. A number that is not one is NaN. */
export function inputOf(form: QuestionForm, decimal: string, withCredit: boolean): QuestionInput {
  const { type } = form;
  const number = (text: string, empty: number) => (text.trim() ? parseNumberInput(text, decimal) ?? NaN : empty);
  return {
    categoryId: form.categoryId, prompt: form.prompt, type,
    choices: type === 'choice' ? form.choices : [],
    isTrue: type === 'true_false' ? form.isTrue : null,
    numeric: type === 'numeric' ? { answer: number(form.answer, NaN), tolerance: number(form.tolerance, 0), unit: form.unit } : null,
    acceptedAnswers: type === 'short_answer' || type === 'fill_blank' ? form.acceptedAnswers : [],
    items: type === 'ordering' ? form.items : [],
    pairs: type === 'matching' ? form.pairs : [],
    explanation: form.explanation, sourceUrl: form.sourceUrl, imageId: form.image?.id ?? null, imageAlt: form.image ? form.imageAlt : '',
    ...(withCredit && { authorCredit: form.authorCredit.trim() || null }),
  };
}

/** What the server would refuse. A number that cannot be read is in the wrong format, not missing. */
export function formErrors(form: QuestionForm, decimal: string, withCredit: boolean): FieldError[] {
  const unreadable = (field: string, text: string) => form.type === 'numeric' && text.trim() !== '' && parseNumberInput(text, decimal) === null ? [field] : [];
  const wrong = [...unreadable('numeric.answer', form.answer), ...unreadable('numeric.tolerance', form.tolerance)];
  return checkQuestion(inputOf(form, decimal, withCredit)).errors
    .map((error) => (wrong.includes(error.field) ? questionError(error.field, 'invalid_format') : error));
}
