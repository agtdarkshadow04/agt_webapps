import { useEffect, useState } from 'react';
import { formatTimestamp } from '@agt/core/lib/datetime';
import { errorText } from '@agt/core/lib/errors';
import { formatTranslation } from '@agt/core/lib/translations';
import { Card, CardList } from '@agt/core/ui/Cards';
import { Chip } from '@agt/core/ui/Chip';
import { NavLink } from '@agt/core/ui/NavLink';
import { TitleBar } from '@agt/core/ui/TitleBar';
import type { HomeContent } from '../lib/api';
import { attemptOutcomes, dailyScore } from '../lib/daily';
import { formatNumber } from '../lib/format';
import { PLAY, categoryHref, viewHref } from '../lib/pages';
import { getHome } from '../lib/quizApi';
import type { Translations } from '../translations';
import { Prompt } from './AnswerFields';
import { Numbers, Streak } from './Numbers';
import { RankedList } from './RankedParts';

interface HomePageProps {
  t: Translations;
  locale: string;
  offsetMinutes: number;
  onCategories: () => void;
  /** By its short name. */
  onCategory: (shortName: string) => void;
  onDaily: () => void;
  onRanked: () => void;
}

/** The front page: the challenge of today, a category to start with, and what is new. */
export function HomePage({ t, locale, offsetMinutes, onCategories, onCategory, onDaily, onRanked }: HomePageProps) {
  const [home, setHome] = useState<HomeContent | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  useEffect(() => {
    const controller = new AbortController();
    getHome(controller.signal).then(setHome).catch((error: unknown) => { if (!controller.signal.aborted) setFailure(error); });
    return () => controller.abort();
  }, []);
  return (
    <section aria-labelledby="home-title">
      <TitleBar id="home-title" title={t.homeTitle} />
      <p className="home-intro">{t.homeIntro}</p>
      <div className="form-actions">
        <NavLink className="button button-primary" href={viewHref(PLAY)} onNavigate={onCategories}>{t.browseCategories}</NavLink>
      </div>
      {failure !== null && <p className="error-note" role="alert">{errorText(failure, t)}</p>}
      {!home && failure === null && <p className="loading-note" role="status">{t.loading}</p>}
      {home && (
        <>
          <CardList>
            {home.daily && <DailyCard t={t} locale={locale} daily={home.daily} onOpen={onDaily} />}
            {home.featured && <FeaturedCard t={t} locale={locale} featured={home.featured} onOpen={onCategory} />}
          </CardList>
          {home.board && (
            <section aria-labelledby="ranked-title">
              <h2 id="ranked-title"><NavLink href={viewHref({ kind: 'ranked' })} onNavigate={onRanked}>{t.rankedBoard}</NavLink></h2>
              {home.board.length ? <RankedList t={t} locale={locale} entries={home.board} /> : <p>{t.boardEmpty}</p>}
            </section>
          )}
          <section aria-labelledby="archive-title">
            <h2 id="archive-title">{t.archive}</h2>
            <Numbers items={[
              [t.archiveQuestions, formatNumber(home.archive.questions, locale)],
              [t.archiveCategories, formatNumber(home.archive.categories, locale)],
              [t.archiveWriters, formatNumber(home.archive.writers, locale)],
            ]} />
          </section>
          <section aria-labelledby="recent-title">
            <h2 id="recent-title">{t.recentQuestions}</h2>
            {!home.recentQuestions.length && <p>{t.noRecentQuestions}</p>}
            <ol className="plain-rows">
              {home.recentQuestions.map(({ id, prompt, authorCredit, approvedAt, shortName, categoryName }) => (
                <li key={id}>
                  <p lang="en"><Prompt t={t} prompt={prompt} /></p>
                  <p className="row-facts">
                    <NavLink href={categoryHref(shortName)} onNavigate={() => onCategory(shortName)}><span lang="en">{categoryName}</span></NavLink>
                    {' · '}{formatTranslation(t.approvedOn, { date: formatTimestamp(approvedAt, locale, offsetMinutes) })}
                    {authorCredit && <>{' · '}{formatTranslation(t.submittedBy, { author: authorCredit })}</>}
                  </p>
                </li>
              ))}
            </ol>
          </section>
        </>
      )}
    </section>
  );
}

function DailyCard({ t, locale, daily: { questionCount, attempt, streak }, onOpen }: {
  t: Translations; locale: string; daily: NonNullable<HomeContent['daily']>; onOpen: () => void;
}) {
  const done = attempt?.finished ? dailyScore(attemptOutcomes(attempt)) : null;
  return (
    <Card title={t.daily} href={viewHref({ kind: 'daily' })} onOpen={onOpen} facts={!streak && t.dailyIntroVisitor}>
      <p>
        {done ? formatTranslation(t.dailyCardDone, { score: formatNumber(done.score, locale), total: formatNumber(done.total, locale) })
          : questionCount ? formatTranslation(t.dailyCard, { count: formatNumber(questionCount, locale) }) : t.dailyNone}
      </p>
      {streak && <Streak t={t} locale={locale} streak={streak} />}
    </Card>
  );
}

function FeaturedCard({ t, locale, featured: { category, chosen }, onOpen }: {
  t: Translations; locale: string; featured: NonNullable<HomeContent['featured']>; onOpen: (shortName: string) => void;
}) {
  return (
    <Card title={category.name} href={categoryHref(category.shortName)} onOpen={() => onOpen(category.shortName)} image={category.cover?.url}
      chips={<Chip>{chosen ? t.featuredCategory : t.categoryOfTheDay}</Chip>}
      facts={formatTranslation(t.questionsAvailable, { count: formatNumber(category.questionCount, locale) })}>
      <p lang="en">{category.description}</p>
    </Card>
  );
}
