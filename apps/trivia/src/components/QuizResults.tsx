import { useEffect, useRef, useState } from 'react';
import { siteBase } from '@agt/core/lib/share';
import { formatTranslation } from '@agt/core/lib/translations';
import { FormField } from '@agt/core/ui/FormField';
import { formatNumber, formatPercent } from '../lib/format';
import type { PublicCategory } from '../lib/api';
import { categoryHref } from '../lib/pages';
import { quizResult, reviewAnswers } from '../lib/quizSession';
import type { QuizResult, QuizSession } from '../lib/quizSession';
import type { Translations } from '../translations';
import { AnswerState, Prompt } from './AnswerFields';
import { correctText, countedAs, givenText } from './answerText';
import { Explanation } from './Explanation';
import { QuestionImage } from './QuestionImage';

function ScoreRing({ t, locale, score, total, percent }: QuizResult & { t: Translations; locale: string }) {
  return (
    <div className="score-ring" role="img" style={{ '--score': `${percent}%` } as React.CSSProperties}
      aria-label={formatTranslation(t.scoreLabel, { score, total, percent: formatPercent(percent, locale) })}>
      <span aria-hidden="true"><strong>{formatNumber(score, locale)}<small>/{formatNumber(total, locale)}</small></strong>{t.scoreCorrect}</span>
    </div>
  );
}

/** The device's own sharing, else the clipboard, else a text to copy by hand. Nothing goes to the server. */
function ShareResult({ t, text, url }: { t: Translations; text: string; url: string }) {
  const [status, setStatus] = useState('');
  const [byHand, setByHand] = useState(false);
  const both = `${text} ${url}`;
  async function share() {
    setStatus('');
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ text, url });
        return;
      } catch (error) {
        // The player closed it.
        if (error instanceof DOMException && error.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(both);
      setByHand(false);
      setStatus(t.shareCopied);
    } catch {
      setByHand(true);
      setStatus(t.shareManual);
    }
  }
  return (
    <>
      <div className="form-actions">
        <button className="button button-secondary" type="button" onClick={() => void share()}>{t.shareResult}</button>
      </div>
      <p className="share-status" role="status">{status}</p>
      {byHand && (
        <FormField label={t.shareManualLabel}>
          {(control) => <textarea {...control} value={both} readOnly rows={3} onFocus={(event) => event.currentTarget.select()} />}
        </FormField>
      )}
    </>
  );
}

/** Every question with the player's answer and the correct one, behind a heading that opens it. */
function AnswerReview({ t, locale, session }: { t: Translations; locale: string; session: QuizSession }) {
  const items = reviewAnswers(session);
  return (
    <details className="answer-review">
      <summary>{t.reviewAnswers}</summary>
      <ol>
        {items.map((item, index) => {
          const meant = countedAs(item);
          return (
            <li key={item.questionId}>
              <p className="quiz-progress-text">{formatTranslation(t.questionProgress, { number: index + 1, total: items.length })}</p>
              <p className="answer-review-prompt" lang="en"><Prompt t={t} prompt={item.prompt} /></p>
              <QuestionImage image={item.image} small />
              <AnswerState right={item.outcome === 'correct'}>{{ correct: t.answerRight, wrong: t.answerWrong, withdrawn: t.answerWithdrawn }[item.outcome]}</AnswerState>
              <p>{formatTranslation(t.youAnswered, { answers: givenText(t, locale, item) })}</p>
              {meant && <p>{formatTranslation(t.countedAs, { answer: meant })}</p>}
              {item.outcome === 'wrong' && <p>{correctText(t, locale, item)}</p>}
              <Explanation t={t} text={item.explanation} sourceUrl={item.sourceUrl} />
            </li>
          );
        })}
      </ol>
    </details>
  );
}

interface QuizResultsProps {
  t: Translations;
  locale: string;
  category: PublicCategory;
  session: QuizSession;
  publicUrl: string | null;
  onReplay: () => void;
  onOther: () => void;
}

export function QuizResults({ t, locale, category, session, publicUrl, onReplay, onOther }: QuizResultsProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const result = quizResult(session);
  const percent = formatPercent(result.percent, locale);
  const rank = t[`rank.${result.rank}`];
  const text = formatTranslation(t.shareText, { product: t.productName, category: category.name, score: result.score, total: result.total, percent, rank });
  return (
    <section className="state-panel quiz-results" aria-labelledby="results-title">
      <ScoreRing t={t} locale={locale} {...result} />
      <div className="form-stack">
        <div>
          <p className="eyebrow">{t.quizComplete}</p>
          <h1 id="results-title" ref={heading} tabIndex={-1}>{rank}</h1>
          <p>{formatTranslation(t.quizResult, { category: category.name, percent })}</p>
        </div>
        <div className="form-actions">
          <button className="button button-primary" type="button" onClick={onReplay}>{t.replayQuiz}</button>
          <button className="button button-secondary" type="button" onClick={onOther}>{t.otherCategory}</button>
        </div>
        <ShareResult t={t} text={text} url={`${siteBase(publicUrl, window.location.origin)}/${categoryHref(category.shortName)}`} />
      </div>
      <AnswerReview t={t} locale={locale} session={session} />
    </section>
  );
}
