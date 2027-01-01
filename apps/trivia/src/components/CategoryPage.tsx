import { useCallback, useEffect, useRef, useState } from 'react';
import { errorText } from '@agt/core/lib/errors';
import { formatTranslation } from '@agt/core/lib/translations';
import type { MemberSession } from '@agt/core/lib/members';
import { NavLink } from '@agt/core/ui/NavLink';
import { TitleBar } from '@agt/core/ui/TitleBar';
import type { PublicCategory, PublicQuiz, PublicSettings, QuizLength } from '../lib/api';
import { formatNumber } from '../lib/format';
import { decimalSeparator } from '../lib/numberInput';
import { PLAY, viewHref } from '../lib/pages';
import { availableLengths } from '../lib/quiz';
import { checkAnswer, getQuiz } from '../lib/quizApi';
import { answerOf, currentQuestion, isFinished, isInProgress, lockAnswer, startSession } from '../lib/quizSession';
import type { QuizSession } from '../lib/quizSession';
import type { Translations } from '../translations';
import { QuestionView } from './QuestionView';
import { QuizResults } from './QuizResults';
import { SaveResult } from './SaveResult';
import { useBestScores } from './useBestScores';

interface CategoryPageProps {
  t: Translations;
  locale: string;
  category: PublicCategory;
  settings: PublicSettings;
  /** Undefined until the server has said who is signed in, null for a visitor. */
  member: MemberSession | null | undefined;
  onCategories: () => void;
  onSignIn: () => void;
  /** Whether leaving the page now would lose answers. */
  onInProgress: (inProgress: boolean) => void;
}

/** A category: the choice of a quiz, the quiz, and its result. */
export function CategoryPage({ t, locale, category, settings, member, onCategories, onSignIn, onInProgress }: CategoryPageProps) {
  const [length, setLength] = useState<QuizLength | null>(null);
  const [quiz, setQuiz] = useState<PublicQuiz | null>(null);
  const [session, setSession] = useState<QuizSession | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const attempt = useRef('');

  const inProgress = session !== null && isInProgress(session);
  useEffect(() => {
    onInProgress(inProgress);
    return () => onInProgress(false);
  }, [inProgress, onInProgress]);

  async function start(chosen: QuizLength) {
    setLength(chosen);
    setQuiz(null);
    setSession(null);
    setFailure(null);
    try {
      const drawn = await getQuiz(category.id, chosen);
      attempt.current = drawn.attempt.id;
      setQuiz(drawn);
      setSession(startSession(drawn.questions));
    } catch (error) {
      setFailure(error);
    }
  }
  const change = useCallback((next: (session: QuizSession) => QuizSession) => setSession((current) => current && next(current)), []);
  async function lock({ attempt: { id, token } }: PublicQuiz, current: QuizSession) {
    const question = currentQuestion(current);
    const answer = answerOf(current, decimalSeparator(locale));
    if (!question || !answer) return;
    const check = await checkAnswer(token, question.id, answer);
    if (attempt.current === id) change((latest) => lockAnswer(latest, answer, check));
  }

  function content() {
    if (!length) return <LengthChoice t={t} locale={locale} category={category} signedIn={Boolean(member)} settings={settings} onChoose={(chosen) => void start(chosen)} />;
    if (failure !== null) {
      return (
        <section className="state-panel">
          <p className="error-note" role="alert">{errorText(failure, t)}</p>
          <button className="button button-primary" type="button" onClick={() => void start(length)}>{t.tryAgain}</button>
        </section>
      );
    }
    if (!quiz || !session) return <p className="loading-note" role="status">{t.loadingQuiz}</p>;
    if (!quiz.questions.length) return <p className="admin-notice" role="status">{t.emptyQuiz}</p>;
    if (isFinished(session)) {
      return (
        <QuizResults t={t} locale={locale} category={category} session={session} publicUrl={settings.publicUrl} signedIn={Boolean(member)} onReplay={() => void start(length)} onOther={onCategories}>
          <SaveResult t={t} locale={locale} member={member} attemptToken={quiz.attempt.token} answers={session.answers} onSignIn={onSignIn} />
        </QuizResults>
      );
    }
    return <QuestionView key={`${quiz.attempt.id}:${session.index}`} t={t} locale={locale} session={session} onSession={change} signedIn={Boolean(member)}
      onLock={() => lock(quiz, session)} />;
  }
  return (
    <>
      <div className="quiz-bar">
        <NavLink className="back-link" href={viewHref(PLAY)} onNavigate={onCategories}>{t.backToCategories}</NavLink>
        {length && <span lang="en">{category.name}</span>}
        {session && <span>{formatTranslation(t.currentScore, { score: formatNumber(session.score, locale) })}</span>}
      </div>
      {content()}
    </>
  );
}

interface LengthChoiceProps extends Pick<CategoryPageProps, 't' | 'locale' | 'category' | 'settings'> {
  signedIn: boolean;
  onChoose: (length: QuizLength) => void;
}

function LengthChoice({ t, locale, category, signedIn, settings: { quiz: { shortLength, longLength } }, onChoose }: LengthChoiceProps) {
  const best = useBestScores(t, locale, signedIn)(category.id);
  const upTo = (count: number) => formatTranslation(t.quizUpTo, { count: formatNumber(count, locale) });
  const lengths = {
    short: { name: t.quizShort, count: upTo(shortLength), text: t.quizShortText },
    long: { name: t.quizLong, count: upTo(longLength), text: t.quizLongText },
    all: { name: t.quizAll, count: formatTranslation(t.quizAllOf, { count: formatNumber(category.questionCount, locale) }), text: t.quizAllText },
  };
  return (
    <section aria-labelledby="category-title">
      <TitleBar id="category-title" title={category.name} />
      <p className="home-intro" lang="en">{category.description}</p>
      {best && <p>{best}</p>}
      <h2>{t.chooseLength}</h2>
      <ul className="length-list">
        {availableLengths(category.questionCount, shortLength, longLength).map((length) => (
          <li key={length}>
            <button type="button" onClick={() => onChoose(length)}>
              <strong>{lengths[length].name}</strong>
              <span>{lengths[length].text}</span>
              <small>{lengths[length].count}</small>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
