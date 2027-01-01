import { useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { errorText } from '@agt/core/lib/errors';
import { formatTranslation } from '@agt/core/lib/translations';
import { CheckIcon, XIcon } from '@agt/core/ui/Icons';
import { decimalSeparator } from '../lib/numberInput';
import { SHORTCUT_COUNT, answerOf, choose, currentQuestion, isChoiceType, isMultiAnswer, matchItem, moveItem, nextQuestion, reviewAnswers, shortcutIndex, typeAnswer } from '../lib/quizSession';
import type { QuizSession } from '../lib/quizSession';
import type { Translations } from '../translations';
import { ChoiceAnswer, MatchAnswer, NumberAnswer, OrderAnswer, PromptWithField, TextAnswer } from './AnswerFields';
import { correctText, countedAs, wrongAnswer } from './answerText';
import { Explanation } from './Explanation';
import { QuestionImage } from './QuestionImage';
import { ReportButton } from './ReportButton';

/** Nobody answers without the picture that the question asks about, unless it takes too long. */
const IMAGE_WAIT_MS = 15_000;

interface QuestionPanelProps {
  t: Translations;
  locale: string;
  session: QuizSession;
  onSession: (change: (session: QuizSession) => QuizSession) => void;
  /** The answer cannot be changed now. */
  disabled: boolean;
  /** How far the quiz is, above the question. */
  progress: ReactNode;
  onSubmit: () => void;
  onImageShown?: () => void;
  /** What follows the answer, in its form: what became of it, and the button. */
  children: ReactNode;
  /** Below the form. */
  footer?: ReactNode;
}

/** A question of any type with its answer. Its page says what happens with the answer. Each question is a view of its own (`key`). */
export function QuestionPanel({ t, locale, session, onSession, disabled, progress, onSubmit, onImageShown, children, footer }: QuestionPanelProps) {
  const id = useId();
  const question = currentQuestion(session)!;
  const panel = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const inputs = useRef<(HTMLInputElement | null)[]>([]);
  const choosing = isChoiceType(question.type);
  const hint = `${id}-hint`;

  useEffect(() => heading.current?.focus(), []);

  // A to F, or 1 to 6, choose an answer; Enter locks it, through the form.
  useEffect(() => {
    if (disabled || !choosing) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      // Not while the player is somewhere else, such as in Settings.
      if (event.target !== document.body && !panel.current?.contains(event.target as Node)) return;
      const index = shortcutIndex(event.key, question.choices.length);
      if (index === null) return;
      event.preventDefault();
      const choiceId = question.choices[index].id;
      onSession((current) => choose(current, choiceId, !isMultiAnswer(question) || !current.selected.includes(choiceId)));
      inputs.current[index]?.focus();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [disabled, choosing, question, onSession]);

  const hints = {
    choice: isMultiAnswer(question) ? t.selectEvery : t.selectOne, true_false: t.selectOne, numeric: t.typeNumber, short_answer: t.typeAnswer, fill_blank: t.fillBlank,
    ordering: t.putInOrder, matching: t.matchItems,
  };
  const field = { t, question, session, disabled, hint };
  const typed = { t, locale, question, value: session.typed, disabled, onType: (text: string) => onSession((current) => typeAnswer(current, text)) };
  const shortcuts = Math.min(question.choices.length, SHORTCUT_COUNT);
  return (
    <section ref={panel} className="state-panel quiz-panel" aria-labelledby={`${id}-prompt`}>
      {progress}
      <h1 id={`${id}-prompt`} ref={heading} tabIndex={-1} lang="en">
        {question.type === 'fill_blank' ? <PromptWithField {...typed} prompt={question.prompt} form={`${id}-form`} hint={hint} /> : question.prompt}
      </h1>
      <p id={hint} className="quiz-hint">
        <strong>{hints[question.type]}</strong>
        {choosing && !session.locked && <span>{formatTranslation(t.shortcutHint, { letters: `A–${String.fromCharCode(64 + shortcuts)}`, numbers: `1–${shortcuts}` })}</span>}
      </p>
      <QuestionImage image={question.image} onShown={onImageShown} />
      <form id={`${id}-form`} className="form-stack" noValidate onSubmit={(event) => { event.preventDefault(); onSubmit(); }}>
        {choosing && <ChoiceAnswer {...field} inputs={inputs} onChoose={(choiceId, checked) => onSession((current) => choose(current, choiceId, checked))} />}
        {question.type === 'numeric' && <NumberAnswer {...typed} />}
        {question.type === 'short_answer' && <TextAnswer {...typed} />}
        {question.type === 'ordering' && <OrderAnswer {...field} onMove={(itemId, to) => onSession((current) => moveItem(current, itemId, to))} />}
        {question.type === 'matching' && <MatchAnswer {...field} onMatch={(itemId, matchId) => onSession((current) => matchItem(current, itemId, matchId))} />}
        {children}
      </form>
      {footer}
    </section>
  );
}

interface QuestionViewProps extends Pick<QuestionPanelProps, 't' | 'locale' | 'session' | 'onSession'> {
  /** Whether the player is a member, who can report a question. */
  signedIn: boolean;
  /** Has the server check the answer, and locks it; rejects when that fails. */
  onLock: () => Promise<void>;
}

/** One question of a quiz: its answer, then whether it was right, then on to the next one. */
export function QuestionView({ t, locale, session, onSession, signedIn, onLock }: QuestionViewProps) {
  const question = currentQuestion(session)!;
  const [checking, setChecking] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const [waiting, setWaiting] = useState(question.image !== null);
  const button = useRef<HTMLButtonElement>(null);
  const disabled = session.locked || checking || waiting;
  const answered = session.locked ? reviewAnswers(session).at(-1)! : null;
  const meant = answered && countedAs(answered);
  const last = session.index === session.questions.length - 1;

  useEffect(() => {
    const timer = window.setTimeout(() => setWaiting(false), IMAGE_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, []);
  // The answer's fields are disabled then, and would lose the focus.
  useEffect(() => { if (session.locked) button.current?.focus(); }, [session.locked]);

  async function submit() {
    if (session.locked) {
      onSession(nextQuestion);
      return;
    }
    if (disabled || !answerOf(session, decimalSeparator(locale))) return;
    setChecking(true);
    setFailure(null);
    try {
      await onLock();
    } catch (error) {
      setFailure(error);
    } finally {
      setChecking(false);
    }
  }

  return (
    <QuestionPanel t={t} locale={locale} session={session} onSession={onSession} disabled={disabled} onSubmit={() => void submit()} onImageShown={() => setWaiting(false)}
      footer={signedIn && answered && answered.outcome !== 'withdrawn' && <ReportButton t={t} question={question} wrongAnswer={wrongAnswer(answered)} />}
      progress={(
        <>
          <p className="quiz-progress-text">{formatTranslation(t.questionProgress, { number: session.index + 1, total: session.questions.length })}</p>
          <progress className="quiz-progress" max={session.questions.length} value={session.index + 1} aria-label={t.quizProgress} />
        </>
      )}>
      <div role="status">
        {waiting && <p>{t.imageLoading}</p>}
        {checking && <p>{t.checkingAnswer}</p>}
        {failure !== null && <p className="error-note">{formatTranslation(t.checkFailed, { reason: errorText(failure, t) })}</p>}
        {answered && (
          <div className={`quiz-feedback ${answered.outcome === 'correct' ? 'is-right' : 'is-wrong'}`}>
            {answered.outcome === 'correct' ? <CheckIcon /> : <XIcon />}
            <div>
              <strong>{{ correct: t.feedbackCorrect, wrong: t.feedbackWrong, withdrawn: t.feedbackWithdrawn }[answered.outcome]}</strong>
              <p>{{ correct: t.scoreUpdated, wrong: correctText(t, locale, answered), withdrawn: t.withdrawnText }[answered.outcome]}</p>
              {meant && <p>{formatTranslation(t.countedAs, { answer: meant })}</p>}
            </div>
          </div>
        )}
      </div>
      {answered && <Explanation t={t} text={answered.explanation} sourceUrl={answered.sourceUrl} />}
      <div className="form-actions quiz-actions">
        <span>{question.authorCredit ? formatTranslation(t.submittedBy, { author: question.authorCredit }) : t.allianceArchive}</span>
        <button ref={button} className="button button-primary" type="submit" aria-busy={checking || waiting || undefined}
          disabled={!session.locked && (disabled || !answerOf(session, decimalSeparator(locale)))}>
          {session.locked ? (last ? t.viewResults : t.nextQuestion) : t.lockAnswer}
        </button>
      </div>
    </QuestionPanel>
  );
}
