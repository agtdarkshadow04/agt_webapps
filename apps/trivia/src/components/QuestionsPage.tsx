import { useEffect, useState } from 'react';
import { formatTimestamp } from '@agt/core/lib/datetime';
import { errorText } from '@agt/core/lib/errors';
import { formatTranslation } from '@agt/core/lib/translations';
import { ActionBar } from '@agt/core/ui/ActionBar';
import { Card, CardList } from '@agt/core/ui/Cards';
import { ActiveFilters, FiltersButton, FiltersDialog } from '@agt/core/ui/Filters';
import { FormField } from '@agt/core/ui/FormField';
import { AlertIcon, PlusIcon, ShieldCheckIcon } from '@agt/core/ui/Icons';
import { QuietButton, QuietLink } from '@agt/core/ui/QuietButton';
import { SearchField } from '@agt/core/ui/SearchField';
import { TitleBar } from '@agt/core/ui/TitleBar';
import { usePageNotices } from '@agt/core/ui/usePageNotices';
import type { PublicCategory } from '../lib/api';
import { formatNumber } from '../lib/format';
import { questionHref, viewHref } from '../lib/pages';
import { listQuestions } from '../lib/questionApi';
import type { QuestionPageData } from '../lib/questionApi';
import { EVERY_QUESTION, activeFilters } from '../lib/questionFilters';
import type { QuestionFilters } from '../lib/questionFilters';
import { QUESTION_STATUSES } from '../lib/questionRules';
import type { QuestionStatus } from '../lib/questionRules';
import { listCategories } from '../lib/quizApi';
import type { Translations } from '../translations';
import { QuestionChips } from './QuestionActions';

interface QuestionsPageProps {
  t: Translations;
  locale: string;
  offsetMinutes: number;
  /** As the address has them. */
  filters: QuestionFilters;
  /** Moderators see everyone's questions, how many wait for review, and how many were reported. Null for whoever sees only their own. */
  review: { waiting: number; reported: number } | null;
  onFilters: (filters: QuestionFilters) => void;
  onOpen: (id: string) => void;
  onNew: () => void;
  pinned: boolean;
  onPin: (pinned: boolean) => void;
}

/** The questions that the member works on, a page at a time, with a search and filters. */
export function QuestionsPage({ t, locale, offsetMinutes, filters, review, onFilters, onOpen, onNew, pinned, onPin }: QuestionsPageProps) {
  const [page, setPage] = useState<QuestionPageData | null>(null);
  const [categories, setCategories] = useState<PublicCategory[]>([]);
  const [failure, setFailure] = useState<unknown>(null);
  const [loading, setLoading] = useState(false);
  const [words, setWords] = useState(filters.q);
  const [filtering, setFiltering] = useState(false);
  const notices = usePageNotices();
  const address = viewHref({ kind: 'questions', filters });

  useEffect(() => {
    const controller = new AbortController();
    // Without them, only the filter by category has nothing to choose from.
    listCategories(controller.signal).then(setCategories).catch(() => {});
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setPage(null);
    setFailure(null);
    setLoading(false);
    setWords(filters.q);
    listQuestions(filters, null, controller.signal).then(setPage)
      .catch((error: unknown) => { if (!controller.signal.aborted) setFailure(error); });
    return () => controller.abort();
  }, [address]);

  async function loadMore(shown: QuestionPageData) {
    setLoading(true);
    notices.clear();
    try {
      const next = await listQuestions(filters, shown.nextCursor);
      // Unless the reader has searched for something else meanwhile.
      setPage((now) => (now === shown ? { ...next, items: [...shown.items, ...next.items] } : now));
    } catch (error) {
      notices.show('error', errorText(error, t));
    } finally {
      setLoading(false);
    }
  }

  const change = (next: Partial<QuestionFilters>) => onFilters({ ...filters, q: words.trim(), ...next });
  const names = { status: t.status, categoryId: t.category, author: t.author };
  const valueOf = (key: keyof typeof names) => {
    if (key === 'status') return t[`status.${filters.status as QuestionStatus}`];
    return key === 'author' ? t.authorMe : categories.find(({ id }) => id === filters.categoryId)?.name ?? '…';
  };
  const counted = (label: string, count: number) => (count ? formatTranslation(t.countedLink, { label, count }) : label);
  // The button of the reports says itself that it is on.
  const active = activeFilters(filters).filter((key) => key !== 'reports').map((key) => ({ key, name: names[key], value: valueOf(key), onRemove: () => change({ [key]: '' }) }));
  const reviewing = filters.status === 'pending' && !filters.author && !filters.reports;
  const reported = filters.reports === 'open';

  return (
    <section aria-labelledby="questions-title">
      <TitleBar id="questions-title" title={t.questions} />
      <p className="home-intro">{t.questionsIntro}</p>
      <ActionBar t={t} label={t.listActions} pinned={pinned} onPin={onPin}
        end={<span className="list-count" role="status">{page ? formatTranslation(t.questionCount, { count: formatNumber(page.total, locale) }) : ''}</span>}>
        <QuietLink icon={<PlusIcon />} label={t.newQuestion} main href={viewHref({ kind: 'write', id: null })} onNavigate={onNew} />
        <SearchField label={t.searchQuestions} words={words} onWords={setWords} onSearch={() => change({})} />
        {review && (
          <>
            <QuietButton icon={<ShieldCheckIcon />} label={counted(t.moderation, review.waiting)} count={review.waiting} aria-pressed={reviewing}
              onClick={() => change({ status: reviewing ? '' : 'pending', author: '', reports: '' })} />
            <QuietButton icon={<AlertIcon />} label={counted(t.reportedQuestions, review.reported)} count={review.reported} aria-pressed={reported}
              onClick={() => change({ status: '', author: '', reports: reported ? '' : 'open' })} />
          </>
        )}
        <FiltersButton t={t} count={active.length} open={filtering} onOpen={() => setFiltering(true)} />
        <ActiveFilters t={t} filters={active} />
      </ActionBar>
      {failure !== null && <p className="error-note" role="alert">{errorText(failure, t)}</p>}
      {!page && failure === null && <p className="loading-note" role="status">{t.loading}</p>}
      {page?.items.length === 0 && <p>{review || filters.q || active.length > 0 ? t.noQuestionsFound : t.noQuestionsWritten}</p>}
      {page && page.items.length > 0 && (
        <CardList>
          {page.items.map((question) => (
            <Card key={question.id} title={question.prompt} href={questionHref(question.id)} onOpen={() => onOpen(question.id)} image={question.imageUrl ?? undefined}
              chips={<QuestionChips t={t} question={question} />}
              facts={`${question.categoryName} · ${question.createdBy ?? t.noAuthor} · ${formatTimestamp(question.updatedAt, locale, offsetMinutes)}`}>
              {question.status === 'rejected' && question.reviewNote && <p>{question.reviewNote}</p>}
            </Card>
          ))}
        </CardList>
      )}
      {page?.nextCursor && (
        <button type="button" className="button button-secondary" disabled={loading} onClick={() => void loadMore(page)}>{t.loadMore}</button>
      )}
      {filtering && (
        <QuestionFiltersDialog t={t} filters={filters} categories={categories} ownOnly={review === null} onClose={() => setFiltering(false)}
          onApply={({ q: _was, ...chosen }) => { setFiltering(false); change(chosen); }} />
      )}
    </section>
  );
}

function QuestionFiltersDialog({ t, filters, categories, ownOnly, onApply, onClose }: {
  t: Translations; filters: QuestionFilters; categories: PublicCategory[]; ownOnly: boolean; onApply: (filters: QuestionFilters) => void; onClose: () => void;
}) {
  const [draft, setDraft] = useState(filters);
  const choice = (key: 'status' | 'categoryId' | 'author', label: string, options: { value: string; name: string }[]) => (
    <FormField label={label}>
      {(control) => (
        <select {...control} value={draft[key]} onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}>
          <option value="">{t.filterAny}</option>
          {options.map(({ value, name }) => <option key={value} value={value}>{name}</option>)}
        </select>
      )}
    </FormField>
  );
  return (
    <FiltersDialog t={t} onClear={() => setDraft(EVERY_QUESTION)} onApply={() => onApply(draft)} onClose={onClose}>
      <div className="filters-grid">
        {choice('status', t.status, QUESTION_STATUSES.map((value) => ({ value, name: t[`status.${value}`] })))}
        {choice('categoryId', t.category, categories.map(({ id, name }) => ({ value: id, name })))}
        {!ownOnly && choice('author', t.author, [{ value: 'me', name: t.authorMe }])}
      </div>
    </FiltersDialog>
  );
}
