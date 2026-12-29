import { Chip } from '@agt/core/ui/Chip';
import type { ChipTone } from '@agt/core/ui/Chip';
import type { OperationsLog } from '../lib/logs';
import type { Translations } from '../translations';

const TONES: Record<string, ChipTone> = { Major: 'warning', Minor: 'info' };

/** How important a log is, and what it is about. A value that has no translation is shown as it is. */
export function LogChips({ t, log }: { t: Translations; log: Pick<OperationsLog, 'significance' | 'eventType'> }) {
  const label = (key: string, value: string) => (t as Record<string, string>)[`${key}.${value}`] ?? value;
  return (
    <>
      <Chip tone={TONES[log.significance] ?? 'neutral'}>{label('significance', log.significance)}</Chip>
      <Chip>{label('eventType', log.eventType)}</Chip>
    </>
  );
}
