import { useState } from 'react';
import type { ReactNode } from 'react';
import { ApiError } from '@agt/core/lib/client';
import { errorText } from '@agt/core/lib/errors';
import { formatTranslation } from '@agt/core/lib/translations';
import { Chip } from '@agt/core/ui/Chip';
import type { ChipTone } from '@agt/core/ui/Chip';
import { ConfirmDialog } from '@agt/core/ui/Dialog';
import { CheckIcon, EyeOffIcon, PenIcon, TrashIcon, XIcon } from '@agt/core/ui/Icons';
import { MenuButton } from '@agt/core/ui/MenuButton';
import { QuietButton, QuietLink } from '@agt/core/ui/QuietButton';
import { usePageNotices } from '@agt/core/ui/usePageNotices';
import type { EventStatus, ManagedEvent } from '../lib/events';
import { viewHref } from '../lib/pages';
import { ADMIN_EVENTS, MEMBER_EVENTS } from '../lib/submissionApi';
import type { EventStep } from '../lib/submissionApi';
import type { Translations } from '../translations';

const TONES: Record<EventStatus, ChipTone> = { pending: 'warning', published: 'success', unpublished: 'neutral', rejected: 'danger' };

/** Where an event stands, for its submitter and those who review it. */
export const StatusChip = ({ t, status }: { t: Translations; status: EventStatus }) => <Chip tone={TONES[status]}>{t[`status.${status}`]}</Chip>;

type AskedStep = Exclude<EventStep, 'publish'>;
/** The steps that ask first, in the menu. An event that is gone takes its page along, so whoever had it open says so. */
const ASKED: Record<AskedStep, { icon: ReactNode; label: keyof Translations; text: keyof Translations; done?: keyof Translations }> = {
  reject: { icon: <XIcon />, label: 'reject', text: 'rejectText', done: 'eventRejected' },
  withdraw: { icon: <TrashIcon />, label: 'withdraw', text: 'withdrawConfirm' },
  unpublish: { icon: <EyeOffIcon />, label: 'unpublish', text: 'unpublishConfirm', done: 'eventUnpublished' },
  delete: { icon: <TrashIcon />, label: 'delete', text: 'deleteEventConfirm' },
};

interface EventActionsOptions {
  t: Translations;
  /** Null while there is none, or for a reader without an account. */
  event: ManagedEvent | null;
  /** In the dashboard, where the form has no address. */
  asAdmin?: boolean;
  onEdit: () => void;
  /** After a step; null once the event is gone. */
  onChanged: (event: ManagedEvent | null) => void;
  /** Loads the event again: someone else has changed it. */
  onStale: () => void;
}

/** What the reader may do with an event. The `question` before a step goes outside the action bar that has the `buttons`. */
export function useEventActions({ t, event, asAdmin = false, onEdit, onChanged, onStale }: EventActionsOptions): { buttons: ReactNode; question: ReactNode } {
  const [asking, setAsking] = useState<AskedStep | null>(null);
  const [busy, setBusy] = useState(false);
  const notices = usePageNotices();
  if (!event) return { buttons: null, question: null };

  async function take(shown: ManagedEvent, step: EventStep) {
    if (busy) return;
    setBusy(true);
    setAsking(null);
    notices.clear();
    try {
      onChanged(await (asAdmin ? ADMIN_EVENTS : MEMBER_EVENTS).take(shown, step));
      const done = step === 'publish' ? 'eventApproved' : ASKED[step].done;
      if (done) notices.show('success', t[done]);
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) onStale();
      notices.show('error', errorText(error, t));
    } finally {
      setBusy(false);
    }
  }

  const asked = (Object.keys(ASKED) as AskedStep[]).filter((step) => event.actions.includes(step));
  const buttons = (
    <>
      {event.actions.includes('edit') && (asAdmin
        ? <QuietButton icon={<PenIcon />} label={t.edit} main onClick={onEdit} />
        : <QuietLink icon={<PenIcon />} label={t.edit} main href={viewHref({ kind: 'submit', id: event.id })} onNavigate={onEdit} />)}
      {event.actions.includes('publish') && <QuietButton icon={<CheckIcon />} label={t.publish} disabled={busy} onClick={() => void take(event, 'publish')} />}
      <MenuButton label={t.moreActions} groups={[asked.map((step) => ({
        key: step, icon: ASKED[step].icon, label: t[ASKED[step].label], danger: true, onSelect: () => setAsking(step),
      }))]} />
    </>
  );
  const question = asking && (
    <ConfirmDialog title={t[ASKED[asking].label]} text={formatTranslation(t[ASKED[asking].text], { name: event.name })} confirmLabel={t[ASKED[asking].label]}
      cancelLabel={t.cancel} onCancel={() => setAsking(null)} onConfirm={() => void take(event, asking)} />
  );
  return { buttons, question };
}
