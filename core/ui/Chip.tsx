import type { ReactNode } from 'react';
import { XIcon } from './Icons';
import { QuietButton } from './QuietButton';

export type ChipTone = 'neutral' | 'success' | 'info' | 'warning' | 'danger';

interface ChipProps {
  tone?: ChipTone;
  icon?: ReactNode;
  /** Text, always: a colour alone says nothing. */
  children: ReactNode;
}

/** A rounded label: a status, a level, a category. */
export function Chip({ tone = 'neutral', icon, children }: ChipProps) {
  return <span className={tone === 'neutral' ? 'chip' : `chip is-${tone}`}>{icon}<span className="chip-text">{children}</span></span>;
}

/** A chip that a button removes, such as an active filter. */
export function RemovableChip({ children, removeLabel, onRemove }: { children: ReactNode; removeLabel: string; onRemove: () => void }) {
  return (
    <span className="chip is-removable">
      <span className="chip-text">{children}</span>
      <QuietButton icon={<XIcon />} label={removeLabel} onClick={onRemove} />
    </span>
  );
}
