import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '@agt/core/lib/client';
import { formatTimestamp } from '@agt/core/lib/datetime';
import { errorText } from '@agt/core/lib/errors';
import { formatTranslation } from '@agt/core/lib/translations';
import { TitleBar } from '@agt/core/ui/TitleBar';
import { usePageNotices } from '@agt/core/ui/usePageNotices';
import type { Ranked, RankedStep, RankedTotals } from '../lib/api';
import { formatNumber } from '../lib/format';
import type { PlayerAnswer } from '../lib/questionTypes';
import { answerRanked, getRanked, nextRanked, setOnBoard, startRankedRun } from '../lib/quizApi';
import { RANKED_AFTER_RUNS, questionLimitMs } from '../lib/ranked';
import type { Translations } from '../translations';
import { Numbers } from './Numbers';
import { MyRankedNumbers, RankedList } from './RankedParts';
import { RankedQuestionView } from './RankedQuestionView';

interface RankedPageProps {
  t: Translations;
  locale: string;
  offsetMinutes: number;
  onSignIn: () => void;
  /** Whether a run is being played. */
  onInProgress: (inProgress: boolean) => void;
}

interface Run { id: string; step: RankedStep; receivedAt: number }

/** Ranked mode: a member's run with its totals, and around it the rules, the board of the season and the Hall of Fame. */
export function RankedPage({ t, locale, offsetMinutes, onSignIn, onInProgress }: RankedPageProps) {
  const [ranked, setRanked] = useState<Ranked | null>(null);
  const [run, setRun] = useState<Run | null>(null);
  const [starting, setStarting] = useState(false);
  /** What became of the last answer. */
  const [note, setNote] = useState('');
  const [failure, setFailure] = useState<{ error: unknown; retry: () => void } | null>(null);

  const load = useCallback(() => {
    setFailure(null);
    setRun(null);
    setNote('');
    getRanked().then(setRanked, (error: unknown) => setFailure({ error, retry: load }));
  }, []);
  useEffect(load, [load]);

  const playing = run !== null && run.step.question !== null;
  useEffect(() => {
    onInProgress(playing);
    return () => onInProgress(false);
  }, [playing, onInProgress]);

  async function next(id: string) {
    setFailure(null);
    try {
      const step = await nextRanked(id);
      setRun({ id, step, receivedAt: performance.now() });
    } catch (error) {
      setFailure({ error, retry: () => void next(id) });
    }
  }
  async function play(id: string | null) {
    setStarting(true);
    setNote('');
    setFailure(null);
    try {
      await next(id ?? await startRankedRun());
    } catch (error) {
      setFailure({ error, retry: load });
    } finally {
      setStarting(false);
    }
  }
  async function answer(id: string, position: number, given: PlayerAnswer) {
    try {
      const { late } = await answerRanked(id, position, given);
      setNote(late ? t.answerLate : t.answerReceived);
    } catch (error) {
      // Answered already, such as in another tab: the run goes on with the next question.
      if (!(error instanceof ApiError && error.code === 'question_not_current')) {
        setFailure({ error, retry: () => void next(id) });
        return;
      }
    }
    await next(id);
  }

  if (failure) {
    return (
      <section aria-labelledby="ranked-title">
        <TitleBar id="ranked-title" title={t.rankedTitle} />
        <p className="error-note" role="alert">{errorText(failure.error, t)}</p>
        <div className="form-actions"><button className="button button-primary" type="button" onClick={failure.retry}>{t.tryAgain}</button></div>
      </section>
    );
  }
  if (run?.step.question) {
    const { id, step: { question }, receivedAt } = run;
    return (
      <>
        <div className="quiz-bar"><span>{t.rankedTitle}</span><span role="status">{note}</span></div>
        <RankedQuestionView key={`${id} ${receivedAt}`} t={t} locale={locale} question={question} receivedAt={receivedAt}
          onAnswer={(given) => void answer(id, question.position, given)} onTimeUp={() => setNote(t.answerTimeUp)} onExpired={() => void next(id)} />
      </>
    );
  }
  if (run?.step.totals) return <Totals t={t} locale={locale} totals={run.step.totals} busy={starting} onAgain={() => void play(null)} onBoard={load} />;
  return (
    <section aria-labelledby="ranked-title">
      <TitleBar id="ranked-title" title={t.rankedTitle} />
      {!ranked && <p className="loading-note" role="status">{t.loading}</p>}
      {ranked && (
        <>
          <Rules t={t} locale={locale} ranked={ranked} />
          {ranked.mine ? (
            <section aria-labelledby="mine-title">
              <h2 id="mine-title">{t.myScores}</h2>
              <MyRankedNumbers t={t} locale={locale} mine={ranked.mine} />
              {ranked.mine.activeRunId && <p>{t.rankedOpen}</p>}
              <div className="form-stack">
                <div className="form-actions">
                  {ranked.mine.activeRunId && <button className="button button-primary" type="button" disabled={starting} onClick={() => void play(ranked.mine!.activeRunId)}>{t.rankedContinue}</button>}
                  <button className={ranked.mine.activeRunId ? 'button button-secondary' : 'button button-primary'} type="button" disabled={starting} onClick={() => void play(null)}>
                    {ranked.mine.activeRunId ? t.rankedStartNew : t.rankedStart}
                  </button>
                </div>
                <ShowMe t={t} onBoard={ranked.mine.onBoard} onChanged={() => void getRanked().then(setRanked, () => {})} />
              </div>
            </section>
          ) : (
            <div className="form-actions">
              <span>{t.signInForRanked}</span>
              <button className="button button-primary" type="button" onClick={onSignIn}>{t.signIn}</button>
            </div>
          )}
          <Board t={t} locale={locale} offsetMinutes={offsetMinutes} ranked={ranked} />
        </>
      )}
    </section>
  );
}

interface PartProps extends Pick<RankedPageProps, 't' | 'locale'> { ranked: Ranked }

function Rules({ t, locale, ranked: { questionsPerRun, secondsPerQuestion } }: PartProps) {
  const seconds = (type: 'choice' | 'numeric' | 'matching') => formatNumber(questionLimitMs(type, secondsPerQuestion) / 1000, locale);
  return (
    <>
      <p className="home-intro">{formatTranslation(t.rankedIntro, { count: formatNumber(questionsPerRun, locale), seconds: seconds('choice') })}</p>
      <ul>
        <li>{formatTranslation(t.rankedTimes, { numeric: seconds('numeric'), longer: seconds('matching') })}</li>
        <li>{t.rankedFinal}</li>
        <li>{t.rankedSecret}</li>
        <li>{t.rankedSpeed}</li>
        <li>{t.rankedCounts}</li>
      </ul>
    </>
  );
}

/** Whether the member is on the public board, kept at once. */
function ShowMe({ t, onBoard, onChanged }: { t: Translations; onBoard: boolean; onChanged: () => void }) {
  const [checked, setChecked] = useState(onBoard);
  const [saving, setSaving] = useState(false);
  const notices = usePageNotices();
  async function change(value: boolean) {
    setChecked(value);
    setSaving(true);
    try {
      await setOnBoard(value);
      notices.show('success', value ? t.nowPublic : t.notPublic);
      onChanged();
    } catch (error) {
      setChecked(!value);
      notices.show('error', errorText(error, t));
    } finally {
      setSaving(false);
    }
  }
  return (
    <div className="text-field">
      <label className="checkbox-field">
        <input type="checkbox" checked={checked} aria-disabled={saving || undefined} aria-describedby="show-me-help" onChange={(event) => { if (!saving) void change(event.target.checked); }} />
        <span>{t.showMePublicly}</span>
      </label>
      <p id="show-me-help" className="field-help">{t.showMeHelp}</p>
    </div>
  );
}

function Board({ t, locale, offsetMinutes, ranked: { ratingRuns, period, board, provisional, hallOfFame } }: PartProps & Pick<RankedPageProps, 'offsetMinutes'>) {
  const date = (at: string) => formatTimestamp(at, locale, offsetMinutes);
  // Without any season, past or planned, there is nothing to say about one.
  const season = period.season !== null ? formatTranslation(t.seasonNow, { name: period.season, date: date(period.endsAt!) })
    : period.endsAt ? formatTranslation(t.offSeasonUntil, { date: date(period.endsAt) })
      : period.startsAt && t.offSeason;
  return (
    <>
      <section aria-labelledby="board-title">
        <h2 id="board-title">{t.rankedBoard}</h2>
        {season && <p>{season}</p>}
        <p className="row-facts">{formatTranslation(t.rankedBoardIntro, { runs: formatNumber(ratingRuns, locale), count: formatNumber(RANKED_AFTER_RUNS, locale) })}</p>
        {board.length ? <RankedList t={t} locale={locale} entries={board} /> : <p>{t.boardEmpty}</p>}
        {provisional.length > 0 && (
          <>
            <h3>{t.provisional}</h3>
            <RankedList t={t} locale={locale} entries={provisional} />
          </>
        )}
      </section>
      {hallOfFame.length > 0 && (
        <section aria-labelledby="hall-title">
          <h2 id="hall-title">{t.hallOfFame}</h2>
          <p className="row-facts">{t.hallIntro}</p>
          {hallOfFame.map(({ id, name, startsAt, endsAt, entries }) => (
            <section key={id} aria-labelledby={`season-${id}`}>
              <h3 id={`season-${id}`}>{name}</h3>
              <p className="row-facts">{formatTranslation(t.hallDates, { start: date(startsAt), end: date(endsAt) })}</p>
              {entries.length ? <RankedList t={t} locale={locale} entries={entries} /> : <p>{t.hallEmpty}</p>}
            </section>
          ))}
        </section>
      )}
    </>
  );
}

interface TotalsProps extends Pick<RankedPageProps, 't' | 'locale'> {
  totals: RankedTotals;
  busy: boolean;
  onAgain: () => void;
  onBoard: () => void;
}

function Totals({ t, locale, totals, busy, onAgain, onBoard }: TotalsProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const number = (value: number) => formatNumber(value, locale);
  const change = totals.ratingChange;
  return (
    <section className="state-panel" aria-labelledby="totals-title">
      <div className="form-stack">
        <div>
          <p className="eyebrow">{t.rankedDone}</p>
          <h1 id="totals-title" ref={heading} tabIndex={-1}>{t.rankedTotals}</h1>
        </div>
        <Numbers items={[
          [t.rankedScore, number(totals.score)],
          [t.rankedCorrect, formatTranslation(t.rankedCorrectOf, { correct: number(totals.correctCount), total: number(totals.countedCount) })],
          [t.averageTime, totals.averageMs === null ? t.noAnswerInTime : formatTranslation(t.seconds, { seconds: number(Math.round(totals.averageMs / 100) / 10) })],
          [t.rating, number(totals.rating)],
          [t.ratingChange, change === null ? t.firstRating : `${change > 0 ? '+' : ''}${number(change)}`],
        ]} />
        <div className="form-actions">
          <button className="button button-primary" type="button" disabled={busy} onClick={onAgain}>{t.rankedAgain}</button>
          <button className="button button-secondary" type="button" onClick={onBoard}>{t.rankedBoard}</button>
        </div>
      </div>
    </section>
  );
}
