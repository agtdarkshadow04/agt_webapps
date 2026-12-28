import { useEffect, useRef, useState } from 'react';
import type { FocusEvent, MouseEvent, PointerEvent, ReactNode } from 'react';
import { useKeepInWindow } from './useKeepInWindow';

interface Tooltip {
  /** For the button or link the tooltip belongs to. */
  handlers: {
    onPointerEnter: (event: PointerEvent) => void;
    onPointerLeave: () => void;
    onFocus: (event: FocusEvent) => void;
    onBlur: () => void;
  };
  /** Goes inside that button or link. */
  tooltip: ReactNode;
  hide: () => void;
}

/**
 * The visible name of an icon without text (WCAG 1.4.13): it shows on hover and on keyboard focus, stays while the
 * pointer is on it, and goes on Escape, on a click and while `off`. Screen readers skip it, since the button has the
 * same name.
 */
export function useTooltip(label: string, off = false): Tooltip {
  const [shown, setShown] = useState<'hover' | 'focus' | null>(null);
  const ref = useRef<HTMLSpanElement>(null);
  const visible = shown !== null && !off;
  useKeepInWindow(ref, visible);
  useEffect(() => {
    if (!visible) return undefined;
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setShown(null); };
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, [visible]);
  const hide = () => setShown(null);
  return {
    handlers: {
      onPointerEnter: (event) => { if (event.pointerType !== 'touch') setShown('hover'); },
      onPointerLeave: hide,
      onFocus: (event) => { if (event.currentTarget.matches(':focus-visible')) setShown('focus'); },
      onBlur: hide,
    },
    // On focus alone it never takes a click meant for what it covers; on hover, a click on it presses nothing.
    tooltip: visible ? (
      <span ref={ref} className={shown === 'focus' ? 'tooltip for-focus' : 'tooltip'} aria-hidden="true"
        onClick={(event: MouseEvent) => { event.preventDefault(); event.stopPropagation(); }}>{label}</span>
    ) : null,
    hide,
  };
}
