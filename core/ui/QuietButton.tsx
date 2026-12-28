import type { ComponentProps, ReactNode } from 'react';
import { NavLink } from './NavLink';
import { useTooltip } from './useTooltip';

interface QuietLook {
  icon: ReactNode;
  /** The translated name, read out and shown as the tooltip. With a `count` or a problem, it says that too. */
  label: string;
  /** How many things the button is about, shown as a badge. */
  count?: number;
  /** The bar's one main action. */
  main?: boolean;
  danger?: boolean;
  /** Something behind the button needs correcting: a red dot. */
  flagged?: boolean;
  className?: string;
}

const lookOf = ({ main, danger, flagged, className }: QuietLook) =>
  ['quiet-button', main && 'is-main', danger && 'is-danger', flagged && 'is-flagged', className].filter(Boolean).join(' ');

/** With a count the name is hidden text instead, so that the visible number is part of it (WCAG 2.5.3). */
const nameOf = ({ label, count }: QuietLook) => (count ? undefined : label);

function Content({ icon, label, count }: QuietLook) {
  return (
    <>
      {icon}
      {count ? (
        <>
          <span className="sr-only">{label}</span>
          <span className="quiet-button-count" aria-hidden="true">{count}</span>
        </>
      ) : null}
    </>
  );
}

type QuietButtonProps = QuietLook & Omit<ComponentProps<'button'>, 'title' | 'aria-label' | 'children'>;

/** An icon button without a box, with its name as a tooltip. `aria-pressed` makes it a toggle, orange while on. */
export function QuietButton({ icon, label, count, main, danger, flagged, className, onClick, type = 'button', ...button }: QuietButtonProps) {
  const look = { icon, label, count, main, danger, flagged, className };
  const { handlers, tooltip, hide } = useTooltip(label, button['aria-expanded'] === true);
  return (
    <button {...button} {...handlers} type={type} aria-label={nameOf(look)} className={lookOf(look)} onClick={(event) => { hide(); onClick?.(event); }}>
      <Content {...look} />
      {tooltip}
    </button>
  );
}

/** A quiet icon that is a link: to a view of the app with `onNavigate`, otherwise to another site in a new tab. */
export function QuietLink({ href, onNavigate, ...look }: QuietLook & { href: string; onNavigate?: () => void }) {
  const { handlers, tooltip } = useTooltip(look.label);
  const content = <><Content {...look} />{tooltip}</>;
  if (onNavigate) return <NavLink {...handlers} aria-label={nameOf(look)} className={lookOf(look)} href={href} onNavigate={onNavigate}>{content}</NavLink>;
  return <a {...handlers} aria-label={nameOf(look)} className={lookOf(look)} href={href} target="_blank" rel="noopener noreferrer">{content}</a>;
}
