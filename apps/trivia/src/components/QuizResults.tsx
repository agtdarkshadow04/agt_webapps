import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { siteBase } from '@agt/core/lib/share';
import { formatTranslation } from '@agt/core/lib/translations';
import { formatPercent } from '../lib/format';
import type { PublicCategory } from '../lib/api';
import { categoryHref } from '../lib/pages';
import { quizResult } from '../lib/quizSession';
import type { QuizSession } from '../lib/quizSession';
import type { Translations } from '../translations';
import { AnswerReview, ScoreRing, ShareResult } from './ResultParts';

interface QuizResultsProps {
  t: Translations;
  locale: string;
  category: PublicCategory;
  session: QuizSession;
  publicUrl: string | null;
  signedIn: boolean;
  onReplay: () => void;
  onOther: () => void;
  /** Whether the result was kept. */
  children: ReactNode;
}

export function QuizResults({ t, locale, category, session, publicUrl, signedIn, onReplay, onOther, children }: QuizResultsProps) {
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
        {children}
        <div className="form-actions">
          <button className="button button-primary" type="button" onClick={onReplay}>{t.replayQuiz}</button>
          <button className="button button-secondary" type="button" onClick={onOther}>{t.otherCategory}</button>
        </div>
        <ShareResult t={t} text={text} url={`${siteBase(publicUrl, window.location.origin)}/${categoryHref(category.shortName)}`} />
      </div>
      <AnswerReview t={t} locale={locale} session={session} signedIn={signedIn} />
    </section>
  );
}
