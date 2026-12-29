import type { CSSProperties, ReactNode } from 'react';
import { readableColor } from '../lib/colors';
import { SECURITY_LEVEL_COLORS } from '../lib/members';
import type { SecurityLevel } from '../lib/members';
import { EyeIcon, XIcon } from './Icons';
import { QuietButton } from './QuietButton';

export type ChipTone = 'neutral' | 'success' | 'info' | 'warning' | 'danger';

interface ChipLook {
  /** A colour of the thing's own, `#RRGGBB`, such as a tag's. One too dark to read is shown lighter. */
  color?: string;
  icon?: ReactNode;
  /** Text, always: a colour alone says nothing. */
  children: ReactNode;
}

const styleOf = (color: string | undefined) => (color ? { '--chip-color': readableColor(color) } as CSSProperties : undefined);

/** A rounded label: a status, a level, a category. */
export function Chip({ tone = 'neutral', color, icon, children }: ChipLook & { tone?: ChipTone }) {
  return <span className={tone === 'neutral' ? 'chip' : `chip is-${tone}`} style={styleOf(color)}>{icon}<span className="chip-text">{children}</span></span>;
}

/** Who may read something: its security level in the level's own colour. `children` replaces the level's name. */
export function SecurityLevelChip({ t, level, children }: { t: Record<`securityLevel.${SecurityLevel}`, string>; level: SecurityLevel; children?: string }) {
  return <Chip color={SECURITY_LEVEL_COLORS[level]} icon={<EyeIcon />}>{children ?? t[`securityLevel.${level}`]}</Chip>;
}

/** A chip that a button removes, such as an active filter. */
export function RemovableChip({ color, icon, children, removeLabel, onRemove }: ChipLook & { removeLabel: string; onRemove: () => void }) {
  return (
    <span className={color ? 'chip is-removable is-colored' : 'chip is-removable'} style={styleOf(color)}>
      {icon}
      <span className="chip-text">{children}</span>
      <QuietButton icon={<XIcon />} label={removeLabel} onClick={onRemove} />
    </span>
  );
}
