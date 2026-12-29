import { useState } from 'react';
import type { ReactNode } from 'react';
import { ApiError } from '@agt/core/lib/client';
import { formatTimestamp } from '@agt/core/lib/datetime';
import { errorText, fieldErrorText } from '@agt/core/lib/errors';
import type { FieldError } from '@agt/core/lib/errors';
import { formatTranslation } from '@agt/core/lib/translations';
import { ConfirmDialog } from '@agt/core/ui/Dialog';
import { CheckIcon, EyeOffIcon, PenIcon, SendIcon, TrashIcon, UndoIcon, XIcon } from '@agt/core/ui/Icons';
import { MenuButton } from '@agt/core/ui/MenuButton';
import type { MenuItem } from '@agt/core/ui/MenuButton';
import { QuietButton, QuietLink } from '@agt/core/ui/QuietButton';
import { ProposedChange, ReviewNote, StepDialog } from '@agt/core/ui/Review';
import type { NoteRule } from '@agt/core/ui/Review';
import { usePageNotices } from '@agt/core/ui/usePageNotices';
import { MAX_NOTE_LENGTH } from '../lib/logRules';
import { logErrorText, proposedFields } from '../lib/logTexts';
import type { LogAction, ManagedLogDetails } from '../lib/logs';
import { viewHref } from '../lib/pages';
import { takeStep } from '../lib/writingApi';
import type { LogStepName, StepOptions } from '../lib/writingApi';
import type { Translations } from '../translations';

interface Step {
  icon: ReactNode;
  label: keyof Translations;
  done: keyof Translations;
  /** A button of its own instead of an entry of the menu. */
  main?: true;
  /** Asks before it happens. */
  asks?: { text: keyof Translations; note: NoteRule; danger?: true };
}

/** In the order of the buttons and the menu. */
const STEPS: Record<LogStepName, Step> = {
  submit: { icon: <SendIcon />, label: 'submitForReview', done: 'logSubmitted', main: true },
  publish: { icon: <CheckIcon />, label: 'publish', done: 'logPublished', main: true },
  acceptRevision: { icon: <CheckIcon />, label: 'acceptRevision', done: 'revisionAccepted', main: true },
  requestChanges: { icon: <UndoIcon />, label: 'requestChanges', done: 'changesRequestedDone', asks: { text: 'requestChangesText', note: 'required' } },
  reject: { icon: <XIcon />, label: 'reject', done: 'logRejected', asks: { text: 'rejectText', note: 'optional', danger: true } },
  requestRevisionChanges: { icon: <UndoIcon />, label: 'requestChanges', done: 'revisionReturned', asks: { text: 'requestRevisionChangesText', note: 'required' } },
  rejectRevision: { icon: <XIcon />, label: 'rejectRevision', done: 'revisionRejected', asks: { text: 'rejectRevisionText', note: 'optional', danger: true } },
  withdraw: { icon: <UndoIcon />, label: 'withdraw', done: 'logWithdrawn' },
  withdrawRevision: { icon: <UndoIcon />, label: 'withdrawRevision', done: 'revisionWithdrawn', asks: { text: 'withdrawRevisionText', note: 'none', danger: true } },
  unpublish: { icon: <EyeOffIcon />, label: 'unpublish', done: 'logUnpublished', asks: { text: 'unpublishText', note: 'optional', danger: true } },
  delete: { icon: <TrashIcon />, label: 'deleteLog', done: 'logDeleted', asks: { text: 'confirmDeleteLog', note: 'none', danger: true } },
};

interface LogActionsOptions {
  t: Translations;
  /** Null while there is none, or for a reader who may only read it. */
  log: ManagedLogDetails | null;
  /** Opens the log's form. The dashboard has none. */
  onEdit?: () => void;
  /** In the dashboard, as the installation Admin. */
  asAdmin?: boolean;
  /** After a step, or once someone else has changed the log. */
  onChanged: (log: ManagedLogDetails | null) => void;
  /** Loads the log again: it is no longer as shown. */
  onStale: () => Promise<void>;
}

/**
 * What the reader may do with a log: change it, and take it through the review. The `question` before a step goes outside
 * the action bar that has the `buttons`: a pinned bar would hold it below the header.
 */
export function useLogActions({ t, log, onEdit, asAdmin, onChanged, onStale }: LogActionsOptions): { buttons: ReactNode; question: ReactNode } {
  const [asking, setAsking] = useState<LogStepName | null>(null);
  const [noteError, setNoteError] = useState<FieldError | null>(null);
  const [busy, setBusy] = useState(false);
  const notices = usePageNotices();

  if (!log) return { buttons: null, question: null };
  const shown = log;

  async function take(step: LogStepName, options: Pick<StepOptions, 'note' | 'notify'> = {}) {
    if (busy) return;
    setBusy(true);
    setNoteError(null);
    notices.clear();
    try {
      const { log: after, announced } = await takeStep(shown, step, { ...options, asAdmin });
      setAsking(null);
      onChanged(after);
      if (after) notices.show('success', announced ? t.logPublishedAnnounced : t[STEPS[step].done]);
    } catch (error) {
      const fields = error instanceof ApiError ? error.fields ?? [] : [];
      const wrongNote = fields.find(({ field }) => field === 'note');
      if (wrongNote) {
        setNoteError(wrongNote);
        return;
      }
      setAsking(null);
      if (error instanceof ApiError && error.status === 409) await onStale();
      // A log that is not complete yet says what is missing.
      notices.show('error', fields.length > 0 ? fields.map((field) => logErrorText(t, field)).join(' ') : errorText(error, t));
    } finally {
      setBusy(false);
    }
  }

  const choose = (step: LogStepName) => {
    setNoteError(null);
    if (STEPS[step].asks || (step === 'publish' && shown.canAnnounce)) setAsking(step);
    else void take(step);
  };
  const steps = (Object.keys(STEPS) as LogStepName[]).filter((step) => log.actions.includes(step));
  const labelOf = (step: LogStepName) => (step === 'submit' && shown.status !== 'draft' ? t.resubmit : t[STEPS[step].label]);
  const entry = (step: LogStepName): MenuItem => ({
    key: step, icon: STEPS[step].icon, label: labelOf(step), danger: STEPS[step].asks?.danger, onSelect: () => choose(step),
  });
  const menu = steps.filter((step) => !STEPS[step].main);
  const revising = !log.actions.includes('edit') && log.actions.includes('revise');
  const asks = asking && STEPS[asking].asks;
  const buttons = (
    <>
      {onEdit && (revising || log.actions.includes('edit')) && (
        <QuietLink icon={<PenIcon />} label={revising ? (log.proposal ? t.editRevision : t.proposeChange) : t.edit} main
          href={viewHref({ kind: 'write', id: log.id })} onNavigate={onEdit} />
      )}
      {steps.filter((step) => STEPS[step].main).map((step) => (
        <QuietButton key={step} icon={STEPS[step].icon} label={labelOf(step)} disabled={busy} onClick={() => choose(step)} />
      ))}
      {menu.length > 0 && (
        <MenuButton label={t.moreActions} groups={[menu.filter((step) => !STEPS[step].asks?.danger), menu.filter((step) => STEPS[step].asks?.danger)]
          .filter((group) => group.length > 0).map((group) => group.map(entry))} />
      )}
    </>
  );
  const title = log.title || t.untitled;
  const question = asking === 'publish' ? (
    <PublishDialog t={t} title={title} onCancel={() => setAsking(null)} onConfirm={(notify) => void take('publish', { notify })} />
  ) : asking && asks && (
    <StepDialog t={t} label={labelOf(asking)} text={formatTranslation(t[asks.text], { title })} note={asks.note}
      maxNote={MAX_NOTE_LENGTH} danger={asks.danger === true} error={noteError ? fieldErrorText(noteError, t.reviewNote, t) : undefined}
      onCancel={() => setAsking(null)} onConfirm={(note) => void take(asking, asks.note === 'none' ? {} : { note })} />
  );
  return { buttons, question };
}

/** The question before the first publication of a log, which can be announced on Discord. */
function PublishDialog({ t, title, onCancel, onConfirm }: { t: Translations; title: string; onCancel: () => void; onConfirm: (notify: boolean) => void }) {
  const [notify, setNotify] = useState(true);
  return (
    <ConfirmDialog title={t.publish} text={formatTranslation(t.publishText, { title })} confirmLabel={t.publish} cancelLabel={t.cancel} tone="primary"
      onCancel={onCancel} onConfirm={() => onConfirm(notify)}>
      <label className="checkbox-field">
        <input type="checkbox" checked={notify} onChange={(event) => setNotify(event.target.checked)} />
        {t.notifyDiscord}
      </label>
    </ConfirmDialog>
  );
}

/** The steps that send something back to its author. */
const SENT_BACK: readonly LogAction[] = ['changes_requested', 'rejected', 'unpublished'];
const CHANGE_SENT_BACK: readonly LogAction[] = ['revision_changes_requested', 'revision_rejected'];

/** The reviewer's last note, until the author has done something about it. */
export function LatestNote({ t, log }: { t: Translations; log: ManagedLogDetails }) {
  const last = log.events.at(-1);
  if (!last?.note || !(log.status === 'published' ? CHANGE_SENT_BACK : SENT_BACK).includes(last.action)) return null;
  return <ReviewNote t={t} name={last.actorName}>{last.note}</ReviewNote>;
}

interface LogProposalProps { t: Translations; log: ManagedLogDetails; locale: string; offsetMinutes: number; headingLevel?: 2 | 3 }

/** The open change of a published log, next to the log as everyone reads it. */
export function LogProposal({ t, log, locale, offsetMinutes, headingLevel = 2 }: LogProposalProps) {
  if (!log.proposal) return null;
  const { authorName, submittedAt, content } = log.proposal;
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <section className="log-proposal" aria-labelledby="log-proposal">
      <Heading id="log-proposal">{formatTranslation(t.revisionBy, { name: authorName, date: formatTimestamp(submittedAt, locale, offsetMinutes) })}</Heading>
      <ProposedChange t={t} fields={proposedFields(t, log, content)} headingLevel={headingLevel === 2 ? 3 : 4} />
    </section>
  );
}
