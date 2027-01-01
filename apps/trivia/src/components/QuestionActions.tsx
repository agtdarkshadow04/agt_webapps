import { useState } from 'react';
import type { ReactNode } from 'react';
import { ApiError } from '@agt/core/lib/client';
import { errorText } from '@agt/core/lib/errors';
import { Chip } from '@agt/core/ui/Chip';
import type { ChipTone } from '@agt/core/ui/Chip';
import { CheckIcon, EyeOffIcon, PenIcon, SendIcon, TrashIcon, UndoIcon } from '@agt/core/ui/Icons';
import { MenuButton } from '@agt/core/ui/MenuButton';
import { QuietButton, QuietLink } from '@agt/core/ui/QuietButton';
import { ReviewNote, StepDialog } from '@agt/core/ui/Review';
import { usePageNotices } from '@agt/core/ui/usePageNotices';
import type { FieldError } from '../lib/errors';
import { viewHref } from '../lib/pages';
import { takeStep } from '../lib/questionApi';
import type { QuestionStepName } from '../lib/questionApi';
import { QUESTION_LIMITS } from '../lib/questionRules';
import type { QuestionStatus } from '../lib/questionRules';
import type { ManagedQuestion, ManagedQuestionDetails } from '../lib/questions';
import type { Translations } from '../translations';
import { questionErrorText } from './questionTexts';

const TONES: Record<QuestionStatus, ChipTone> = { draft: 'neutral', pending: 'warning', approved: 'success', rejected: 'danger' };

export const QuestionChips = ({ t, question: { status, type } }: { t: Translations; question: Pick<ManagedQuestion, 'status' | 'type'> }) => (
  <>
    <Chip tone={TONES[status]}>{t[`status.${status}`]}</Chip>
    <Chip>{t[`type.${type}`]}</Chip>
  </>
);

/** The note of the last rejection, until the question is approved. One from before the history began does not say whose it is. */
export function RejectionNote({ t, question: { reviewNote, events } }: { t: Translations; question: ManagedQuestionDetails }) {
  if (!reviewNote) return null;
  return <ReviewNote t={t} name={events.filter(({ action }) => action === 'rejected').at(-1)?.actorName ?? t['role.Moderator']}>{reviewNote}</ReviewNote>;
}

interface Step {
  icon: ReactNode;
  label: keyof Translations;
  done: keyof Translations;
  /** Asks before it happens, a rejection for its note. */
  asks?: keyof Translations;
}

/** In the order of the buttons. Those that are not `MENU` have a button of their own. */
const STEPS: Record<QuestionStepName, Step> = {
  submit: { icon: <SendIcon />, label: 'submitForReview', done: 'questionSubmitted' },
  approve: { icon: <CheckIcon />, label: 'approve', done: 'questionApproved' },
  reject: { icon: <UndoIcon />, label: 'reject', done: 'questionRejected', asks: 'rejectText' },
  unpublish: { icon: <EyeOffIcon />, label: 'unpublish', done: 'questionUnpublished', asks: 'unpublishText' },
  delete: { icon: <TrashIcon />, label: 'deleteQuestion', done: 'questionDeleted', asks: 'confirmDeleteQuestion' },
};
const MENU: readonly QuestionStepName[] = ['unpublish', 'delete'];

interface QuestionActionsOptions {
  t: Translations;
  /** Null while it loads. */
  question: ManagedQuestionDetails | null;
  onEdit: () => void;
  /** After a step; null once the question is deleted. `done` says what happened. */
  onChanged: (question: ManagedQuestionDetails | null, done: string) => void;
  /** Loads the question again: it is no longer as shown. */
  onStale: () => Promise<void>;
}

/** What the reader may do with a question. The `dialog` goes outside the action bar that has the `buttons`: a pinned bar would hold it below the header. */
export function useQuestionActions({ t, question, onEdit, onChanged, onStale }: QuestionActionsOptions): { buttons: ReactNode; dialog: ReactNode } {
  const [asking, setAsking] = useState<QuestionStepName | null>(null);
  const [noteError, setNoteError] = useState<FieldError | null>(null);
  const [busy, setBusy] = useState(false);
  const notices = usePageNotices();
  if (!question) return { buttons: null, dialog: null };

  async function take(step: QuestionStepName, note?: string) {
    if (busy) return;
    setBusy(true);
    setNoteError(null);
    notices.clear();
    try {
      const after = await takeStep(question!, step, note);
      setAsking(null);
      onChanged(after, t[STEPS[step].done]);
    } catch (error) {
      const wrongNote = error instanceof ApiError && error.fields?.find(({ field }) => field === 'note');
      if (wrongNote) {
        setNoteError(wrongNote as FieldError);
        return;
      }
      setAsking(null);
      if (error instanceof ApiError && error.status === 409) await onStale();
      notices.show('error', errorText(error, t));
    } finally {
      setBusy(false);
    }
  }

  const choose = (step: QuestionStepName) => {
    setNoteError(null);
    if (STEPS[step].asks) setAsking(step);
    else void take(step);
  };
  const steps = (Object.keys(STEPS) as QuestionStepName[]).filter((step) => question.actions.includes(step));
  const labelOf = (step: QuestionStepName) => (step === 'submit' && question.status === 'rejected' ? t.resubmit : t[STEPS[step].label]);
  const menu = steps.filter((step) => MENU.includes(step));
  const asks = asking && STEPS[asking].asks;
  return {
    buttons: (
      <>
        {question.actions.includes('edit') && (
          <QuietLink icon={<PenIcon />} label={t.edit} main href={viewHref({ kind: 'write', id: question.id })} onNavigate={onEdit} />
        )}
        {steps.filter((step) => !MENU.includes(step)).map((step) => (
          <QuietButton key={step} icon={STEPS[step].icon} label={labelOf(step)} disabled={busy} onClick={() => choose(step)} />
        ))}
        {menu.length > 0 && (
          <MenuButton label={t.moreActions} groups={[menu.map((step) => ({ key: step, icon: STEPS[step].icon, label: labelOf(step), danger: true, onSelect: () => choose(step) }))]} />
        )}
      </>
    ),
    dialog: asking && asks && (
      <StepDialog t={t} label={labelOf(asking)} text={t[asks]} note={asking === 'reject' ? 'required' : 'none'} maxNote={QUESTION_LIMITS.reviewNote.max} danger
        error={noteError ? questionErrorText(t, noteError) : undefined} onCancel={() => setAsking(null)} onConfirm={(note) => void take(asking, asking === 'reject' ? note : undefined)} />
    ),
  };
}
