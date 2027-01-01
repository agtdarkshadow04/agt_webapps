import { fieldErrorText } from '@agt/core/lib/errors';
import { formatTranslation } from '@agt/core/lib/translations';
import type { FieldError } from '../lib/errors';
import type { Translations } from '../translations';

/** A, B, C and so on, as players see them before the answers. */
export const choiceLetter = (index: number): string => String.fromCharCode(65 + index);

/** What a field of the question form is called, each entry of a list with its place. */
export function questionFieldLabel(t: Translations, field: string): string {
  const [list, place, side] = field.split('.');
  const index = Number(place);
  if (place !== undefined && Number.isInteger(index)) {
    const number = index + 1;
    if (list === 'choices') return formatTranslation(t.answerLabel, { letter: choiceLetter(index) });
    if (list === 'acceptedAnswers') return formatTranslation(t.acceptedLabel, { number });
    return formatTranslation(side === 'right' ? t.pairMatchLabel : t.itemLabel, { number });
  }
  if (field === 'imageAlt') return t.imageAlt;
  if (field === 'note') return t.reviewNote;
  return t[`input.${field}` as keyof Translations] ?? field;
}

export const questionErrorText = (t: Translations, error: FieldError): string => fieldErrorText(error, questionFieldLabel(t, error.field), t);

/** What the writer may want to look at again. */
export function noticeText(t: Translations, notice: FieldError): string {
  if (notice.code === 'duplicate') return t.duplicateNotice;
  return notice.code === 'recommended' ? t.noExplanation : questionErrorText(t, notice);
}
