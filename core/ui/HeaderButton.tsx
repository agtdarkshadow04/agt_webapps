import type { ReactNode } from 'react';
import { NavLink } from './NavLink';
import { useTooltip } from './useTooltip';

interface HeaderButtonProps {
  icon: ReactNode;
  /** The translated name, read out and shown as the tooltip: a header button has no visible text. */
  label: string;
  /** How many things wait behind the button, shown as a badge. The label says it too. */
  count?: number;
  /** A class of its own, such as `settings-button`; the look comes from the core alone. */
  className?: string;
}

interface Acts extends HeaderButtonProps {
  /** The `id` of the dialog the button opens, and whether it is open; left out by a button that acts at once. */
  dialog?: { id: string; open: boolean };
  onClick: () => void;
}

interface OpensView extends HeaderButtonProps {
  /** The address of the view, opened in place by `onNavigate`; without it, another site, opened in a new tab. */
  href: string;
  onNavigate?: () => void;
  /** Whether that view is the one shown. */
  current?: boolean;
}

/** One button of the header, the same in every app: it opens a dialog or a view of the app, or acts at once. */
export function HeaderButton(props: Acts | OpensView) {
  const { icon, label, count, className } = props;
  const { handlers, tooltip, hide } = useTooltip(label, 'dialog' in props && props.dialog?.open);
  const shared = {
    ...handlers,
    className: `header-button${className ? ` ${className}` : ''}`,
    // With a badge the name is hidden text instead, so that the visible number is part of it (WCAG 2.5.3).
    'aria-label': count ? undefined : label,
  };
  const content = (
    <>
      {icon}
      {count ? (
        <>
          <span className="sr-only">{label}</span>
          <span className="header-button-count" aria-hidden="true">{count}</span>
        </>
      ) : null}
      {tooltip}
    </>
  );
  if ('href' in props) {
    if (!props.onNavigate) return <a {...shared} href={props.href} target="_blank" rel="noopener noreferrer">{content}</a>;
    return <NavLink {...shared} href={props.href} onNavigate={props.onNavigate} aria-current={props.current ? 'page' : undefined}>{content}</NavLink>;
  }
  return (
    <button {...shared} type="button" onClick={() => { hide(); props.onClick(); }}
      aria-haspopup={props.dialog && 'dialog'} aria-expanded={props.dialog?.open} aria-controls={props.dialog?.id}>
      {content}
    </button>
  );
}
