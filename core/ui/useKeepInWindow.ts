import { useLayoutEffect } from 'react';
import type { RefObject } from 'react';

/** The space left free between a tooltip or menu and the window's edge, in pixels. */
const EDGE = 8;

/**
 * Moves a tooltip or an open menu, placed below the element that holds it, so that none of it is outside the window:
 * sideways as far as needed, and above that element when there is no room below but there is above.
 */
function keepInWindow(element: HTMLElement): void {
  element.classList.remove('opens-up');
  element.removeAttribute('style');
  const box = element.getBoundingClientRect();
  const holder = element.parentElement?.getBoundingClientRect();
  if (!holder) return;
  const left = Math.max(EDGE, Math.min(box.left, document.documentElement.clientWidth - EDGE - box.width));
  if (Math.abs(left - box.left) > 0.5) {
    // `left` rather than a shift: Chromium still counts the unshifted place as page width when only a shift changes.
    Object.assign(element.style, { left: `${left - holder.left}px`, right: 'auto', transform: 'none' });
  }
  if (box.bottom > window.innerHeight - EDGE && holder.top - box.height > EDGE) element.classList.add('opens-up');
}

/** Keeps the tooltip or menu inside the window while it is open, also when the window changes size. */
export function useKeepInWindow(ref: RefObject<HTMLElement | null>, open: boolean): void {
  useLayoutEffect(() => {
    if (!open) return undefined;
    const place = () => { if (ref.current) keepInWindow(ref.current); };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [ref, open]);
}
