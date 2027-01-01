import { useState } from 'react';
import type { ReactNode } from 'react';
import { formatTranslation } from '@agt/core/lib/translations';
import { ChevronDownIcon, ChevronUpIcon, TrashIcon } from '@agt/core/ui/Icons';
import { QuietButton } from '@agt/core/ui/QuietButton';
import { TextField } from '@agt/core/ui/TextField';
import { matchingAnswer } from '../lib/answerMatching';
import { decimalSeparator } from '../lib/numberInput';
import { EMPTY_PAIR } from '../lib/questionForm';
import type { QuestionForm } from '../lib/questionForm';
import { QUESTION_LIMITS } from '../lib/questionRules';
import { moveInList } from '../lib/quizSession';
import type { Translations } from '../translations';
import { choiceLetter, questionFieldLabel } from './questionTexts';

interface ContentProps {
  t: Translations;
  locale: string;
  form: QuestionForm;
  disabled: boolean;
  errorOf: (field: string) => string | undefined;
  onChange: (next: Partial<QuestionForm>) => void;
}

/** The fields of the chosen type: what makes an answer correct. */
export function QuestionContentFields(props: ContentProps) {
  const { t, locale, form, disabled, errorOf, onChange } = props;
  const fieldset = (field: string, help: string, children: ReactNode) => (
    <fieldset className="form-stack question-content" disabled={disabled}>
      <legend>{questionFieldLabel(t, field)}</legend>
      <p className="field-help">{help}</p>
      {children}
      {errorOf(field) && <p className="field-error" role="alert">{errorOf(field)}</p>}
    </fieldset>
  );
  const text = (field: string, value: string, set: (text: string) => void, more: { max?: number; help?: string } = {}) => (
    <TextField label={questionFieldLabel(t, field)} help={more.help} error={errorOf(field)} lang="en" autoComplete="off" maxLength={more.max ?? QUESTION_LIMITS.choiceText.max}
      value={value} onChange={(event) => set(event.target.value)} />
  );
  /** A text of a list's entry, as wide as its buttons leave it. */
  const entryText = (...of: Parameters<typeof text>) => <div className="question-entry-field">{text(...of)}</div>;
  const entries = <Entry,>(list: Entry[], set: (list: Entry[]) => void) => ({
    replace: (index: number, entry: Entry) => set(list.map((other, at) => (at === index ? entry : other))),
    remove: (index: number) => set(list.filter((_, at) => at !== index)),
    add: (entry: Entry) => set([...list, entry]),
  });
  const removeButton = (label: string, count: number, min: number, onClick: () => void) => (
    count > min && <QuietButton icon={<TrashIcon />} label={label} onClick={onClick} />
  );
  const addButton = (label: string, count: number, max: number, onClick: () => void) => (
    count < max && <div><button type="button" className="button button-secondary" onClick={onClick}>{label}</button></div>
  );

  switch (form.type) {
    case 'choice': {
      const { replace, remove, add } = entries(form.choices, (choices) => onChange({ choices }));
      return fieldset('choices', t.answersHelp, (
        <>
          {form.choices.map((choice, index) => {
            const letter = choiceLetter(index);
            return (
              <div key={index} className="question-entry">
                {entryText(`choices.${index}`, choice.text, (value) => replace(index, { ...choice, text: value }))}
                <label className="checkbox-field">
                  <input type="checkbox" checked={choice.isCorrect} aria-label={formatTranslation(t.correctLabel, { letter })}
                    onChange={(event) => replace(index, { ...choice, isCorrect: event.target.checked })} />
                  {t.correct}
                </label>
                {removeButton(formatTranslation(t.removeAnswer, { letter }), form.choices.length, QUESTION_LIMITS.choices.min, () => remove(index))}
              </div>
            );
          })}
          {addButton(t.addAnswer, form.choices.length, QUESTION_LIMITS.choices.max, () => add({ text: '', isCorrect: false }))}
        </>
      ));
    }
    case 'true_false': return (
      <fieldset className="choice-group" disabled={disabled}>
        <legend>{t['input.isTrue']}</legend>
        {[true, false].map((value) => (
          <label key={String(value)}>
            <input type="radio" name="question-is-true" checked={form.isTrue === value} onChange={() => onChange({ isTrue: value })} />
            {value ? t.answerTrue : t.answerFalse}
          </label>
        ))}
        <p className="field-help">{t.trueFalseHelp}</p>
      </fieldset>
    );
    case 'numeric': {
      const number = (field: 'answer' | 'tolerance', help: string) => (
        <TextField label={questionFieldLabel(t, `numeric.${field}`)} help={help} error={errorOf(`numeric.${field}`)} disabled={disabled} inputMode="decimal" autoComplete="off" maxLength={40}
          value={form[field]} onChange={(event) => onChange({ [field]: event.target.value })} />
      );
      return (
        <div className="write-row">
          {number('answer', formatTranslation(t.numberHelp, { separator: decimalSeparator(locale) }))}
          {number('tolerance', t.toleranceHelp)}
          {text('numeric.unit', form.unit, (unit) => onChange({ unit }), { max: QUESTION_LIMITS.unit.max, help: t.unitHelp })}
        </div>
      );
    }
    case 'short_answer':
    case 'fill_blank': {
      const { replace, remove, add } = entries(form.acceptedAnswers, (acceptedAnswers) => onChange({ acceptedAnswers }));
      return (
        <>
          {fieldset('acceptedAnswers', t.acceptedHelp, (
            <>
              {form.acceptedAnswers.map((answer, index) => (
                <div key={index} className="question-entry">
                  {entryText(`acceptedAnswers.${index}`, answer, (value) => replace(index, value))}
                  {removeButton(formatTranslation(t.removeAccepted, { number: index + 1 }), form.acceptedAnswers.length, QUESTION_LIMITS.acceptedAnswers.min, () => remove(index))}
                </div>
              ))}
              {addButton(t.addAccepted, form.acceptedAnswers.length, QUESTION_LIMITS.acceptedAnswers.max, () => add(''))}
            </>
          ))}
          <TryAnswer t={t} accepted={form.acceptedAnswers} />
        </>
      );
    }
    case 'ordering': {
      const { replace, remove, add } = entries(form.items, (items) => onChange({ items }));
      const last = form.items.length - 1;
      const move = (index: number, to: number) => onChange({ items: moveInList(form.items, index, to) });
      return fieldset('items', t.itemsHelp, (
        <>
          {form.items.map((item, index) => (
            <div key={index} className="question-entry">
              {entryText(`items.${index}`, item, (value) => replace(index, value))}
              <QuietButton icon={<ChevronUpIcon />} label={formatTranslation(t.moveUp, { number: index + 1 })} disabled={index === 0} onClick={() => move(index, index - 1)} />
              <QuietButton icon={<ChevronDownIcon />} label={formatTranslation(t.moveDown, { number: index + 1 })} disabled={index === last} onClick={() => move(index, index + 1)} />
              {removeButton(formatTranslation(t.removeItem, { number: index + 1 }), form.items.length, QUESTION_LIMITS.items.min, () => remove(index))}
            </div>
          ))}
          {addButton(t.addItem, form.items.length, QUESTION_LIMITS.items.max, () => add(''))}
        </>
      ));
    }
    case 'matching': {
      const { replace, remove, add } = entries(form.pairs, (pairs) => onChange({ pairs }));
      return fieldset('pairs', t.pairsHelp, (
        <>
          {form.pairs.map((pair, index) => (
            <div key={index} className="question-entry">
              {entryText(`pairs.${index}.left`, pair.left, (left) => replace(index, { ...pair, left }))}
              {entryText(`pairs.${index}.right`, pair.right, (right) => replace(index, { ...pair, right }))}
              {removeButton(formatTranslation(t.removePair, { number: index + 1 }), form.pairs.length, QUESTION_LIMITS.pairs.min, () => remove(index))}
            </div>
          ))}
          {addButton(t.addPair, form.pairs.length, QUESTION_LIMITS.pairs.max, () => add(EMPTY_PAIR))}
        </>
      ));
    }
  }
}

/** Shows at once whether a typed answer would count. */
function TryAnswer({ t, accepted }: { t: Translations; accepted: string[] }) {
  const [given, setGiven] = useState('');
  const match = given.trim() ? matchingAnswer(given, accepted.filter((answer) => answer.trim())) : null;
  return (
    <div>
      <TextField label={t.tryLabel} help={t.tryHelp} lang="en" autoComplete="off" maxLength={QUESTION_LIMITS.choiceText.max} value={given} onChange={(event) => setGiven(event.target.value)} />
      <p className="question-try" role="status">{given.trim() && (match === null ? t.tryRejected : formatTranslation(t.tryAccepted, { answer: match }))}</p>
    </div>
  );
}
