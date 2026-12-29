import { Chip } from '@agt/core/ui/Chip';
import type { ChipTone } from '@agt/core/ui/Chip';
import type { LogStatus } from '../lib/logRules';
import type { ManagedLog, OperationsLog } from '../lib/logs';
import type { Translations } from '../translations';

const TONES: Record<string, ChipTone> = { Major: 'warning', Minor: 'info' };

/** How important a log is, and what it is about: a draft may not say yet. A value that has no translation is shown as it is. */
export function LogChips({ t, log }: { t: Translations; log: Pick<OperationsLog, 'significance' | 'eventType'> }) {
  const label = (key: string, value: string) => (t as Record<string, string>)[`${key}.${value}`] ?? value;
  return (
    <>
      {log.significance && <Chip tone={TONES[log.significance] ?? 'neutral'}>{label('significance', log.significance)}</Chip>}
      {log.eventType && <Chip>{label('eventType', log.eventType)}</Chip>}
    </>
  );
}

const STATUS_TONES: Record<LogStatus, ChipTone> = {
  draft: 'neutral', submitted: 'warning', changes_requested: 'warning', published: 'success', rejected: 'danger', unpublished: 'neutral',
};

/** Where a log stands, and whether a change of it is open: for its author and the reviewers. */
export function StatusChips({ t, log }: { t: Translations; log: Pick<ManagedLog, 'status' | 'proposalStatus'> }) {
  return (
    <>
      <Chip tone={STATUS_TONES[log.status]}>{t[`status.${log.status}`]}</Chip>
      {log.proposalStatus && <Chip tone="warning">{log.proposalStatus === 'submitted' ? t.revisionWaiting : t.revisionChangesRequested}</Chip>}
    </>
  );
}
