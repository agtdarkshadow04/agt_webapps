import { useEffect, useRef, useState } from 'react';
import { formatTranslation } from '@agt/core/lib/translations';
import { ClockIcon } from '@agt/core/ui/Icons';
import type { RankedQuestion } from '../lib/api';
import { formatNumber } from '../lib/format';
import { decimalSeparator } from '../lib/numberInput';
import type { PlayerAnswer } from '../lib/questionTypes';
import { answerOf, startSession } from '../lib/quizSession';
import { GRACE_MS } from '../lib/ranked';
import type { Translations } from '../translations';
import { QuestionPanel } from './QuestionView';

const TICK_MS = 200;
/** When the time that is left is said aloud, once. */
const LOW_SECONDS = 5;

interface RankedQuestionViewProps {
  t: Translations;
  locale: string;
  question: RankedQuestion;
  /** The clock of `performance.now()` when the question arrived. */
  receivedAt: number;
  onAnswer: (answer: PlayerAnswer) => void;
  /** The time is up, without an answer. */
  onTimeUp: () => void;
  /** The server lets the question expire as well now. */
  onExpired: () => void;
}

/** A question of a ranked run, against the clock. What is chosen when the time is up is sent. */
export function RankedQuestionView({ t, locale, question, receivedAt, onAnswer, onTimeUp, onExpired }: RankedQuestionViewProps) {
  const [session, setSession] = useState(() => startSession([{ ...question, id: String(question.position), image: null, authorCredit: null }]));
  const [now, setNow] = useState(receivedAt);
  const [sent, setSent] = useState(false);
  const left = Math.max(0, question.remainingMs - (now - receivedAt));
  const isOver = left === 0;
  const answer = answerOf(session, decimalSeparator(locale));

  function submit() {
    if (sent || isOver || !answer) return;
    setSent(true);
    onAnswer(answer);
  }

  useEffect(() => {
    if (sent || isOver) return undefined;
    const timer = window.setInterval(() => setNow(performance.now()), TICK_MS);
    return () => window.clearInterval(timer);
  }, [sent, isOver]);

  const atTheEnd = useRef(() => {});
  atTheEnd.current = () => {
    if (answer) {
      setSent(true);
      onAnswer(answer);
    } else onTimeUp();
  };
  const expired = useRef(onExpired);
  expired.current = onExpired;
  useEffect(() => {
    if (!isOver || sent) return undefined;
    atTheEnd.current();
    return undefined;
    // Once, when the time runs out.
  }, [isOver]);
  const waiting = isOver && !sent;
  useEffect(() => {
    if (!waiting) return undefined;
    const timer = window.setTimeout(() => expired.current(), GRACE_MS + 500);
    return () => window.clearTimeout(timer);
  }, [waiting]);

  const seconds = Math.ceil(left / 1000);
  const timeLeft = formatTranslation(t.timeLow, { seconds: formatNumber(seconds, locale) });
  return (
    <QuestionPanel t={t} locale={locale} session={session} onSession={setSession} disabled={sent || isOver} onSubmit={submit}
      progress={(
        <>
          <p className="quiz-progress-text">{formatTranslation(t.questionProgress, { number: question.position + 1, total: question.questionCount })}</p>
          <p className="time-left" aria-hidden="true"><ClockIcon />{formatTranslation(t.timeLeft, { seconds: formatNumber(seconds, locale) })}</p>
          <progress className="quiz-progress" max={question.limitMs} value={left} aria-label={timeLeft} />
          <p className="sr-only" role="status">{seconds > 0 && seconds <= LOW_SECONDS && formatTranslation(t.timeLow, { seconds: formatNumber(LOW_SECONDS, locale) })}</p>
        </>
      )}>
      <div className="form-actions quiz-actions">
        <button className="button button-primary" type="submit" aria-busy={sent || undefined} disabled={sent || isOver || !answer}>
          {sent ? t.sendingAnswer : t.submitAnswer}
        </button>
      </div>
    </QuestionPanel>
  );
}
