import { useEffect, useRef, useState } from 'react';
import type { DragEvent, ReactNode } from 'react';
import { formatTranslation } from '@agt/core/lib/translations';
import { CheckIcon, ChevronDownIcon, ChevronUpIcon, XIcon } from '@agt/core/ui/Icons';
import { QuietButton } from '@agt/core/ui/QuietButton';
import { TextField } from '@agt/core/ui/TextField';
import type { PublicQuestion } from '../lib/api';
import { decimalSeparator, parseNumberInput } from '../lib/numberInput';
import { QUESTION_LIMITS, splitBlank } from '../lib/questionRules';
import { SHORTCUT_COUNT, choiceState, isMultiAnswer, itemPlacement, pairPlacement, shortcutKeys } from '../lib/quizSession';
import type { ChoiceState, QuizSession } from '../lib/quizSession';
import type { Translations } from '../translations';
import { choiceText } from './answerText';

/** An icon and words, never colour alone. */
export const AnswerState = ({ right, children }: { right: boolean; children: ReactNode }) => (
  <span className={`answer-state ${right ? 'is-right' : 'is-wrong'}`}>{right ? <CheckIcon /> : <XIcon />}{children}</span>
);

interface FieldProps {
  t: Translations;
  question: PublicQuestion;
  session: QuizSession;
  disabled: boolean;
  /** The id of the line that says what to do. */
  hint: string;
}

const CHOICE_CLASSES: Record<ChoiceState, string> = { 'correct-chosen': ' is-right', 'correct-missed': ' is-right', 'wrong-chosen': ' is-wrong', other: ' is-other' };

/** The choices: radio buttons, or checkboxes when more than one is correct. */
export function ChoiceAnswer({ t, question, session, disabled, hint, inputs, onChoose }: FieldProps & {
  inputs: { current: (HTMLInputElement | null)[] };
  onChoose: (choiceId: string, checked: boolean) => void;
}) {
  return (
    <fieldset className="answer-choices" aria-describedby={hint}>
      <legend className="sr-only">{t.answerChoices}</legend>
      <ol className="answer-list">
        {question.choices.map((choice, index) => {
          const state = choiceState(session, choice.id);
          return (
            <li key={choice.id}>
              <label className={`answer${state ? CHOICE_CLASSES[state] : ''}`}>
                <input ref={(element) => { inputs.current[index] = element; }} type={isMultiAnswer(question) ? 'checkbox' : 'radio'} name={`answer-${question.id}`}
                  aria-keyshortcuts={index < SHORTCUT_COUNT ? shortcutKeys(index) : undefined}
                  checked={session.selected.includes(choice.id)} disabled={disabled} onChange={(event) => onChoose(choice.id, event.target.checked)} />
                <span className="answer-marker" aria-hidden="true">{String.fromCharCode(65 + index)}</span>
                <span className="answer-text" lang={question.type === 'true_false' ? undefined : 'en'}>{choiceText(t, question.type, choice.text)}</span>
                {state === 'correct-chosen' && <AnswerState right>{t.answerRight}</AnswerState>}
                {state === 'correct-missed' && <AnswerState right>{t.answerMissed}</AnswerState>}
                {state === 'wrong-chosen' && <AnswerState right={false}>{t.answerWrong}</AnswerState>}
              </label>
            </li>
          );
        })}
      </ol>
    </fieldset>
  );
}

interface TypedProps {
  t: Translations;
  locale: string;
  question: PublicQuestion;
  value: string;
  disabled: boolean;
  onType: (text: string) => void;
}

/** A number, with the decimal separator of the reader's language. */
export function NumberAnswer({ t, locale, question: { unit }, value, disabled, onType }: TypedProps) {
  const separator = decimalSeparator(locale);
  const invalid = value.trim() !== '' && parseNumberInput(value, separator) === null;
  return (
    <div className="typed-answer">
      <TextField label={unit ? formatTranslation(t.yourAnswerIn, { unit }) : t.yourAnswer} help={formatTranslation(t.numberHelp, { separator })}
        error={invalid ? t.numberInvalid : undefined} value={value} inputMode="decimal" autoComplete="off" spellCheck={false} maxLength={40}
        disabled={disabled} onChange={(event) => onType(event.target.value)} />
    </div>
  );
}

const TEXT_INPUT = { type: 'text', lang: 'en', autoComplete: 'off', autoCapitalize: 'off', spellCheck: false, maxLength: QUESTION_LIMITS.choiceText.max } as const;

export function TextAnswer({ t, value, disabled, onType }: Omit<TypedProps, 'locale' | 'question'>) {
  return (
    <div className="typed-answer">
      <TextField {...TEXT_INPUT} label={t.yourAnswer} value={value} disabled={disabled} onChange={(event) => onType(event.target.value)} />
    </div>
  );
}

/** A prompt with the field where its blank is. The field belongs to the form `form`, so Enter locks the answer. */
export function PromptWithField({ t, prompt, form, hint, value, disabled, onType }: Omit<TypedProps, 'locale' | 'question'> & { prompt: string; form: string; hint: string }) {
  const parts = splitBlank(prompt);
  if (!parts) return prompt;
  return (
    <>
      {parts.before}
      <input {...TEXT_INPUT} className="blank-field" form={form} aria-label={t.missingWord} aria-describedby={hint} value={value} disabled={disabled}
        onChange={(event) => onType(event.target.value)} />
      {parts.after}
    </>
  );
}

/** A prompt to read, with a line for its blank if it has one. */
export function Prompt({ t, prompt }: { t: Translations; prompt: string }) {
  const parts = splitBlank(prompt);
  return parts ? <>{parts.before}<span className="blank-line"><span className="sr-only">{t.missingWord}</span></span>{parts.after}</> : prompt;
}

/** The items in the player's order. Buttons move them, and a mouse can drag them. */
export function OrderAnswer({ t, question, session, disabled, hint, onMove }: FieldProps & { onMove: (itemId: string, to: number) => void }) {
  const [announcement, setAnnouncement] = useState('');
  const [dragged, setDragged] = useState<string | null>(null);
  const buttons = useRef(new Map<string, HTMLButtonElement | null>());
  const moved = useRef<{ id: string; by: 1 | -1 } | null>(null);
  const { order } = session;
  const textOf = (id: string) => question.choices.find((item) => item.id === id)?.text ?? '';

  // Focus stays with the item that moved: on its other button once it has reached an end.
  useEffect(() => {
    if (!moved.current) return;
    const { id, by } = moved.current;
    moved.current = null;
    const end = by < 0 ? 0 : order.length - 1;
    buttons.current.get(`${id}:${order[end] === id ? -by : by}`)?.focus();
  }, [order]);

  function move(id: string, to: number) {
    onMove(id, to);
    setAnnouncement(formatTranslation(t.itemMoved, { item: textOf(id), position: to + 1, total: order.length }));
  }
  const drop = (event: DragEvent, to: number) => {
    event.preventDefault();
    if (dragged) move(dragged, to);
    setDragged(null);
  };
  const button = (id: string, index: number, by: 1 | -1) => {
    const label = formatTranslation(by < 0 ? t.moveItemUp : t.moveItemDown, { item: textOf(id) });
    return (
      <QuietButton ref={(element) => { buttons.current.set(`${id}:${by}`, element); }} icon={by < 0 ? <ChevronUpIcon /> : <ChevronDownIcon />}
        label={label} disabled={index === (by < 0 ? 0 : order.length - 1)}
        onClick={() => { moved.current = { id, by }; move(id, index + by); }} />
    );
  };
  return (
    <>
      <ol className="answer-list" aria-label={t.itemsInOrder} aria-describedby={hint}>
        {order.map((id, index) => {
          const place = itemPlacement(session, id);
          return (
            <li key={id} className={`answer-item${place ? (place.right ? ' is-right' : ' is-wrong') : ''}${dragged === id ? ' is-dragged' : ''}`} draggable={!disabled}
              onDragStart={(event) => { setDragged(id); event.dataTransfer.effectAllowed = 'move'; }} onDragEnd={() => setDragged(null)}
              onDragOver={(event) => { if (dragged) event.preventDefault(); }} onDrop={(event) => drop(event, index)}>
              <span className="answer-marker" aria-hidden="true">{index + 1}</span>
              <span className="answer-text" lang="en">{textOf(id)}</span>
              {place && <AnswerState right={place.right}>{place.right ? t.rightPlace : formatTranslation(t.belongsAt, { position: place.position + 1 })}</AnswerState>}
              {!disabled && <span className="answer-item-buttons">{button(id, index, -1)}{button(id, index, 1)}</span>}
            </li>
          );
        })}
      </ol>
      <p className="sr-only" role="status">{announcement}</p>
    </>
  );
}

/** Each item with a list of the matches. A match belongs to one item, so choosing it takes it from another, which is announced. */
export function MatchAnswer({ t, question, session, disabled, hint, onMatch }: FieldProps & { onMatch: (itemId: string, matchId: string) => void }) {
  const [announcement, setAnnouncement] = useState('');
  const matchText = (id: string) => question.matches.find((match) => match.id === id)?.text ?? '';
  function match(itemId: string, matchId: string) {
    const loser = question.choices.find(({ id }) => id !== itemId && matchId !== '' && session.pairs[id] === matchId);
    onMatch(itemId, matchId);
    setAnnouncement(loser ? formatTranslation(t.itemUnmatched, { item: loser.text }) : '');
  }
  return (
    <>
      <ol className="answer-list" aria-label={t.itemsToMatch} aria-describedby={hint}>
        {question.choices.map((item, index) => {
          const place = pairPlacement(session, item.id);
          return (
            <li key={item.id} className={`answer-item${place ? (place.right ? ' is-right' : ' is-wrong') : ''}`}>
              <span className="answer-marker" aria-hidden="true">{String.fromCharCode(65 + index)}</span>
              <label className="answer-text" htmlFor={`match-${item.id}`} lang="en">{item.text}</label>
              <span className="field answer-match">
                <select id={`match-${item.id}`} value={session.pairs[item.id] ?? ''} disabled={disabled} onChange={(event) => match(item.id, event.target.value)}>
                  <option value="">{t.chooseMatch}</option>
                  {question.matches.map(({ id, text }) => <option key={id} value={id} lang="en">{text}</option>)}
                </select>
              </span>
              {place && <AnswerState right={place.right}>{place.right ? t.rightMatch : formatTranslation(t.matchesWith, { item: matchText(place.matchId) })}</AnswerState>}
            </li>
          );
        })}
      </ol>
      <p className="sr-only" role="status">{announcement}</p>
    </>
  );
}
