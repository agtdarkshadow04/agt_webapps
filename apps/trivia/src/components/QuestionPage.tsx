import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '@agt/core/lib/client';
import { formatTimestamp } from '@agt/core/lib/datetime';
import { errorText } from '@agt/core/lib/errors';
import { ActionBar } from '@agt/core/ui/ActionBar';
import { History } from '@agt/core/ui/Review';
import { NavLink } from '@agt/core/ui/NavLink';
import { TitleBar } from '@agt/core/ui/TitleBar';
import { usePageNotices } from '@agt/core/ui/usePageNotices';
import { QUESTIONS, viewHref } from '../lib/pages';
import { getQuestion } from '../lib/questionApi';
import type { ManagedQuestionDetails } from '../lib/questions';
import type { Translations } from '../translations';
import { QuestionChips, RejectionNote, useQuestionActions } from './QuestionActions';
import { QuestionPreview } from './QuestionPreview';
import { QuestionReports } from './QuestionReports';

interface QuestionPageProps {
  t: Translations;
  locale: string;
  offsetMinutes: number;
  id: string;
  pinned: boolean;
  onPin: (pinned: boolean) => void;
  onEdit: () => void;
  onQuestions: () => void;
  /** Something changed that the header counts. */
  onChanged: () => void;
  onDeleted: (done: string) => void;
}

/** One question for its writer and the Moderators: its correct answer, where it stands, what was decided, and the next step. */
export function QuestionPage({ t, locale, offsetMinutes, id, pinned, onPin, onEdit, onQuestions, onChanged, onDeleted }: QuestionPageProps) {
  const [question, setQuestion] = useState<ManagedQuestionDetails | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const notices = usePageNotices();

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      setQuestion(await getQuestion(id, signal));
      setFailure(null);
    } catch (error) {
      if (!signal?.aborted) setFailure(error);
    }
  }, [id]);
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const actions = useQuestionActions({
    t, question, onEdit, onStale: load,
    onChanged: (after, done) => {
      onChanged();
      if (!after) {
        onDeleted(done);
        return;
      }
      setQuestion(after);
      notices.show('success', done);
    },
  });

  if (failure instanceof ApiError && failure.status === 404) return <MissingQuestion t={t} onQuestions={onQuestions} />;
  if (failure !== null) return <p className="error-note" role="alert">{errorText(failure, t)}</p>;
  if (!question) return <p className="loading-note" role="status">{t.loading}</p>;

  return (
    <section className="question-page" aria-labelledby="question-title">
      <TitleBar id="question-title" title={question.prompt} chips={<QuestionChips t={t} question={question} />}
        facts={[
          { label: t.category, value: question.categoryName },
          { label: t.author, value: question.createdBy ?? t.noAuthor },
          { label: t['input.authorCredit'], value: question.authorCredit ?? t.allianceArchive },
          ...(question.approvedAt ? [{ label: t['status.approved'], value: formatTimestamp(question.approvedAt, locale, offsetMinutes) }] : []),
        ]} />
      <ActionBar t={t} label={t.listActions} pinned={pinned} onPin={onPin} end={null}>
        {actions.buttons}
      </ActionBar>
      {question.actions.length === 0 && <p className="admin-notice">{t.questionReadOnly}</p>}
      <RejectionNote t={t} question={question} />
      <QuestionReports t={t} locale={locale} offsetMinutes={offsetMinutes} reports={question.reports} onStale={load}
        onClosed={(closed) => {
          setQuestion((now) => now && { ...now, reports: now.reports.map((report) => (report.id === closed.id ? closed : report)) });
          onChanged();
        }} />
      <QuestionPreview t={t} locale={locale} question={question} imageUrl={question.imageUrl} withoutPrompt />
      <History t={t} locale={locale} offsetMinutes={offsetMinutes} steps={question.events.map(({ action, ...step }) => ({ ...step, label: t[`event.${action}`] }))} />
      {actions.dialog}
    </section>
  );
}

/** In place of a question that does not exist or is another member's: the page never says which. */
function MissingQuestion({ t, onQuestions }: { t: Translations; onQuestions: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <section className="state-panel" aria-labelledby="question-missing">
      <h1 id="question-missing" ref={heading} tabIndex={-1}>{t.questionMissing}</h1>
      <p>{t.questionMissingText}</p>
      <p><NavLink className="back-link" href={viewHref(QUESTIONS)} onNavigate={onQuestions}>{t.allQuestions}</NavLink></p>
    </section>
  );
}
