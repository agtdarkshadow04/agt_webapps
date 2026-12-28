import { useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { MoreIcon } from './Icons';
import { QuietButton } from './QuietButton';
import { useKeepInWindow } from './useKeepInWindow';

export interface MenuItem {
  key: string;
  icon: ReactNode;
  label: string;
  danger?: boolean;
  onSelect: () => void;
}

interface MenuButtonProps {
  /** The name of the button and of its menu. */
  label: string;
  icon?: ReactNode;
  /** The entries, in groups separated by a line. */
  groups: MenuItem[][];
}

/**
 * A quiet button that opens a menu (the ARIA menu button pattern). Enter, Space or Down opens it on its first entry;
 * the arrow keys, Home and End move; Escape closes it and focus returns to the button; Tab or a click elsewhere closes
 * it. Choosing an entry closes the menu first, so a dialog it opens returns focus to the button.
 */
export function MenuButton({ label, icon = <MoreIcon />, groups }: MenuButtonProps) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const id = useId();
  const shown = groups.filter((group) => group.length > 0);

  useKeepInWindow(menuRef, open);

  useEffect(() => {
    if (!open) return undefined;
    menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    const away = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!menuRef.current?.contains(target) && !buttonRef.current?.contains(target)) setOpen(false);
    };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, [open]);

  const close = () => {
    setOpen(false);
    buttonRef.current?.focus();
  };

  const keyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const entries = Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
    const index = entries.indexOf(document.activeElement as HTMLElement);
    const last = entries.length - 1;
    const next = { ArrowDown: index >= last ? 0 : index + 1, ArrowUp: index <= 0 ? last : index - 1, Home: 0, End: last }[event.key];
    if (next !== undefined) {
      event.preventDefault();
      entries[next]?.focus();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.key === 'Tab') {
      setOpen(false);
    }
  };

  if (shown.length === 0) return null;
  return (
    <div className="menu-anchor">
      <QuietButton ref={buttonRef} icon={icon} label={label} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined}
        onClick={() => setOpen(!open)}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowDown' || open) return;
          event.preventDefault();
          setOpen(true);
        }} />
      {open && (
        <div id={id} ref={menuRef} role="menu" aria-label={label} className="menu" onKeyDown={keyDown}>
          {shown.map((group, index) => (
            <div key={group[0].key} role="none" className="menu-group">
              {index > 0 && <hr className="menu-separator" />}
              {group.map((item) => (
                <button key={item.key} type="button" role="menuitem" tabIndex={-1} className={item.danger ? 'menu-item is-danger' : 'menu-item'}
                  onClick={() => { close(); item.onSelect(); }}>
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
