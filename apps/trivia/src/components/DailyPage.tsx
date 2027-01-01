import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '@agt/core/lib/client';
import { formatTimestamp } from '@agt/core/lib/datetime';
import { errorText } from '@agt/core/lib/errors';
import type { MemberSession } from '@agt/core/lib/members';
import { siteBase } from '@agt/core/lib/share';
import { formatTranslation } from '@agt/core/lib/translations';
import { TitleBar } from '@agt/core/ui/TitleBar';
import type { Daily } from '../lib/api';
import { attemptOutcomes, dailyGrid, dailyScore, dailyShareText } from '../lib/daily';
import type { DailyOutcome } from '../lib/daily';
import { formatNumber } from '../lib/format';
import { decimalSeparator } from '../lib/numberInput';
import { viewHref } from '../lib/pages';
import { scorePercent } from '../lib/quiz';
import { answerDaily, checkDailyAnswer, getDaily } from '../lib/quizApi';
import { answerOf, currentQuestion, isFinished, isInProgress, lockAnswer, startSession } from '../lib/quizSession';
import type { QuizSession } from '../lib/quizSession';
import type { Translations } from '../translations';
import { Streak } from './Numbers';
import { QuestionView } from './QuestionView';
import { AnswerReview, ScoreRing, ShareResult } from './ResultParts';

interface DailyPageProps {
  t: Translations;
  locale: string;
  offsetMinutes: number;
  /** Null for a visitor. */
  member: MemberSession | null;
  publicUrl: string | null;
  onSignIn: () => void;
  /** Whether leaving the page now would lose answers. */
  onInProgress: (inProgress: boolean) => void;
}

/** The Daily Challenge: what it is, its questions, and how it went. A member goes on where they left off. */
export function DailyPage({ t, locale, offsetMinutes, member, publicUrl, onSignIn, onInProgress }: DailyPageProps) {
  const [daily, setDaily] = useState<Daily | null>(null);
  const [session, setSession] = useState<QuizSession | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [over, setOver] = useState(false);

  const load = useCallback(async () => {
    setDaily(null);
    setSession(null);
    setFailure(null);
    setOver(false);
    try {
      setDaily(await getDaily());
    } catch (error) {
      setFailure(error);
    }
  }, []);
  useEffect(() => void load(), [load]);

  // A member's answers are kept, so only a visitor can lose them.
  const atRisk = member === null && session !== null && isInProgress(session);
  useEffect(() => {
    onInProgress(atRisk);
    return () => onInProgress(false);
  }, [atRisk, onInProgress]);

  const played = session !== null && isFinished(session);
  // The questions of the day changed before the member's first answer: the server still waits for others than these.
  const more = member !== null && played && !daily?.attempt?.finished;
  useEffect(() => { if (more) void load(); }, [more, load]);

  const change = useCallback((next: (session: QuizSession) => QuizSession) => setSession((current) => current && next(current)), []);
  async function lock({ day }: Daily, current: QuizSession) {
    const question = currentQuestion(current);
    const answer = answerOf(current, decimalSeparator(locale));
    if (!question || !answer) return;
    try {
      const sent = { day, questionId: question.id, answer };
      const result = member ? await answerDaily(sent) : await checkDailyAnswer(sent);
      if (result !== 'withdrawn' && 'attempt' in result) {
        const { attempt, streak } = result;
        setDaily((now) => now && { ...now, attempt, streak });
      }
      change((latest) => lockAnswer(latest, answer, result !== 'withdrawn' && 'check' in result ? result.check : result));
    } catch (error) {
      const code = error instanceof ApiError ? error.code : null;
      if (code === 'daily_day_over') setOver(true);
      // In another tab, for example.
      else if (code === 'daily_answered') await load();
      else throw error;
    }
  }

  if (session && !played && !over && daily) {
    const question = currentQuestion(session)!;
    return (
      <>
        <div className="quiz-bar">
          <span>{t.daily}</span>
          <span lang="en">{daily.questions.find(({ id }) => id === question.id)?.category.name}</span>
        </div>
        <QuestionView key={question.id} t={t} locale={locale} session={session} onSession={change} signedIn={member !== null}
          onLock={() => lock(daily, session)} />
      </>
    );
  }
  if (daily && !over && !more && (daily.attempt?.finished || played)) {
    return <DailyResult t={t} locale={locale} offsetMinutes={offsetMinutes} daily={daily} session={session} publicUrl={publicUrl} onSignIn={member ? null : onSignIn} />;
  }

  function content() {
    if (over) return { text: <p role="alert">{t.dailyOver}</p>, action: { label: t.dailyStartToday, run: () => void load() } };
    if (failure !== null) return { text: <p className="error-note" role="alert">{errorText(failure, t)}</p>, action: { label: t.tryAgain, run: () => void load() } };
    if (!daily) return { text: <p className="loading-note" role="status">{t.loading}</p> };
    if (!daily.questions.length) return { text: <p>{t.dailyNone}</p> };
    return {
      text: (
        <>
          <p>{formatTranslation(t.dailyIntro, { count: formatNumber(daily.attempt?.answers.length ?? daily.questions.length, locale) })}</p>
          <p>{member ? t.dailyIntroMember : t.dailyIntroVisitor}</p>
          {daily.attempt && <Grid t={t} locale={locale} outcomes={attemptOutcomes(daily.attempt)} />}
          {daily.streak && <Streak t={t} locale={locale} streak={daily.streak} />}
        </>
      ),
      action: { label: daily.attempt ? t.dailyContinue : t.dailyStart, run: () => setSession(startSession(daily.questions)) },
      signIn: member === null,
    };
  }
  const { text, action, signIn } = content();
  return (
    <section aria-labelledby="daily-title">
      <TitleBar key={String(over)} id="daily-title" title={t.dailyTitle} />
      <div className="form-stack">
        {text}
        {action && (
          <div className="form-actions">
            <button className="button button-primary" type="button" onClick={action.run}>{action.label}</button>
            {signIn && <button className="button button-secondary" type="button" onClick={onSignIn}>{t.signIn}</button>}
          </div>
        )}
      </div>
    </section>
  );
}

function Grid({ t, locale, outcomes }: { t: Translations; locale: string; outcomes: DailyOutcome[] }) {
  const { score, total } = dailyScore(outcomes);
  const label = formatTranslation(t.dailyGridLabel, { score: formatNumber(score, locale), total: formatNumber(total, locale) });
  return <p className="daily-grid" role="img" aria-label={label}>{dailyGrid(outcomes)}</p>;
}

interface DailyResultProps extends Pick<DailyPageProps, 't' | 'locale' | 'offsetMinutes' | 'publicUrl'> {
  daily: Daily;
  /** Null when the member finished earlier: the answers themselves are not kept. */
  session: QuizSession | null;
  /** Null for a member. */
  onSignIn: (() => void) | null;
}

function DailyResult({ t, locale, offsetMinutes, daily: { day, nextDayAt, attempt, streak }, session, publicUrl, onSignIn }: DailyResultProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const outcomes: DailyOutcome[] = attempt ? attemptOutcomes(attempt) : session!.answers.map(({ outcome }) => (outcome === 'withdrawn' ? 'left_out' : outcome));
  const { score, total } = dailyScore(outcomes);
  return (
    <section className="state-panel quiz-results" aria-labelledby="daily-title">
      <ScoreRing t={t} locale={locale} score={score} total={total} percent={scorePercent(score, total)} />
      <div className="form-stack">
        <div>
          <p className="eyebrow">{t.daily}</p>
          <h1 id="daily-title" ref={heading} tabIndex={-1}>{t.dailyDone}</h1>
          <p>{formatTranslation(t.dailyResult, { score: formatNumber(score, locale), total: formatNumber(total, locale) })}</p>
        </div>
        <Grid t={t} locale={locale} outcomes={outcomes} />
        {streak && <Streak t={t} locale={locale} streak={streak} />}
        <p>{formatTranslation(t.dailyNext, { time: formatTimestamp(nextDayAt, locale, offsetMinutes) })}</p>
        {onSignIn && (
          <div className="form-actions">
            <span>{t.dailyIntroVisitor}</span>
            <button className="button button-secondary" type="button" onClick={onSignIn}>{t.signIn}</button>
          </div>
        )}
        <ShareResult t={t} text={dailyShareText({ t, day, outcomes, streak: streak?.current ?? 0 })} url={`${siteBase(publicUrl, window.location.origin)}/${viewHref({ kind: 'daily' })}`} />
      </div>
      {session && <AnswerReview t={t} locale={locale} session={session} signedIn={onSignIn === null} />}
    </section>
  );
}
