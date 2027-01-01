import { formatTranslation } from '@agt/core/lib/translations';
import { matchingAnswer, normalizeTypedAnswer } from '../lib/answerMatching';
import { formatAmount } from '../lib/format';
import { acceptedRange } from '../lib/numberInput';
import type { QuestionType } from '../lib/questionTypes';
import type { ReviewItem } from '../lib/quizSession';
import type { Translations } from '../translations';

/** True and False are in the reader's language; every other answer is as its writer wrote it, in English. */
export const choiceText = (t: Translations, type: QuestionType, text: string): string =>
  (type === 'true_false' ? (text === 'True' ? t.answerTrue : t.answerFalse) : text);

const pairsText = (pairs: ReviewItem['pairs']) => pairs.map(({ left, right }) => `${left} → ${right}`).join(', ');

/** What the player answered. */
export function givenText(t: Translations, locale: string, item: ReviewItem): string {
  if (item.text !== null) return item.text;
  if (item.number !== null) return formatAmount(item.number, item.unit, locale);
  if (item.order.length) return item.order.join(', ');
  if (item.pairs.length) return pairsText(item.pairs);
  return item.chosen.map((text) => choiceText(t, item.type, text)).join(', ');
}

/** The correct answer, in words. */
export function correctText(t: Translations, locale: string, item: ReviewItem): string {
  const amount = (value: number) => formatAmount(value, item.unit, locale);
  switch (item.type) {
    case 'numeric': {
      if (!item.correctNumber) return '';
      const { answer, tolerance } = item.correctNumber;
      if (!tolerance) return formatTranslation(t.correctAnswer, { answers: amount(answer) });
      const { min, max } = acceptedRange(answer, tolerance);
      return formatTranslation(t.correctNumberRange, { answer: amount(answer), min: amount(min), max: amount(max) });
    }
    case 'short_answer':
    case 'fill_blank': return formatTranslation(item.accepted.length > 1 ? t.acceptedAnswers : t.correctAnswer, { answers: item.accepted.join(', ') });
    case 'ordering': return formatTranslation(t.correctOrder, { items: item.correctOrder.join(', ') });
    case 'matching': return formatTranslation(t.correctPairs, { pairs: pairsText(item.correctPairs) });
    default: return formatTranslation(item.correct.length > 1 ? t.correctAnswers : t.correctAnswer, { answers: item.correct.map((text) => choiceText(t, item.type, text)).join(', ') });
  }
}

/** The accepted answer that a typed one counted as, when it was written in another way, such as with a typo. */
export function countedAs(item: ReviewItem): string | null {
  if (item.outcome !== 'correct' || item.text === null) return null;
  const match = matchingAnswer(item.text, item.accepted);
  return match !== null && normalizeTypedAnswer(match) !== normalizeTypedAnswer(item.text) ? match : null;
}

/** What the player typed, when it did not count. Empty for everything else. */
export const wrongAnswer = (item: ReviewItem): string => (item.outcome === 'wrong' ? item.text ?? '' : '');
