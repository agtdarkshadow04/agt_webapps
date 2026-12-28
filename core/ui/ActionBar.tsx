import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { CoreTranslations } from '../lib/translations';
import { PinIcon } from './Icons';
import { QuietButton } from './QuietButton';

interface ActionBarProps {
  t: CoreTranslations;
  /** What the bar is for, read out by screen readers. */
  label: string;
  /** Whether the bar stays below the header while the page scrolls. The app keeps the choice in its settings. */
  pinned?: boolean;
  /** Shows the Pin button after the bar's own buttons. */
  onPin?: (pinned: boolean) => void;
  /** Buttons after the Pin button. */
  end?: ReactNode;
  children: ReactNode;
}

/** The lowest window that a pinned bar may take space from, in pixels. */
const MIN_HEIGHT = 480;

/**
 * One row of quiet icon buttons on a thin line, above what they act on. Pinned, it sticks below the header, unless the
 * two would cover more than a third of the window or the window is low: then it scrolls away as if it were not pinned.
 * Only while it is stuck does it get a backdrop, the header's and as wide as the window; in place it sits on the page.
 */
export function ActionBar({ t, label, pinned = false, onPin, end, children }: ActionBarProps) {
  const bar = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<'' | ' is-pinned' | ' is-pinned is-stuck'>('');
  useEffect(() => {
    const element = bar.current;
    if (!pinned || !element) {
      setState('');
      return undefined;
    }
    let pending = 0;
    const measure = () => {
      pending = 0;
      const header = Number.parseFloat(getComputedStyle(element).getPropertyValue('--header-height')) || 0;
      const box = element.getBoundingClientRect();
      const fits = window.innerHeight >= MIN_HEIGHT && header + box.height <= window.innerHeight / 3;
      // In place, the bar is below where it sticks; stuck, it is exactly there while the page has scrolled.
      setState(!fits ? '' : window.scrollY > 0 && box.top <= header + 0.5 ? ' is-pinned is-stuck' : ' is-pinned');
      // What the page scrolls to has to stop below the bar.
      document.documentElement.style.setProperty('--action-bar-height', `${fits ? box.height : 0}px`);
      element.style.setProperty('--bleed-left', `${box.left}px`);
      element.style.setProperty('--bleed-width', `${document.documentElement.clientWidth}px`);
    };
    const schedule = () => { if (!pending) pending = window.requestAnimationFrame(measure); };
    measure();
    // Its height changes with its content and the text size, which decides whether it may stay pinned.
    const observer = new ResizeObserver(schedule);
    observer.observe(element);
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      if (pending) window.cancelAnimationFrame(pending);
      document.documentElement.style.removeProperty('--action-bar-height');
    };
  }, [pinned]);
  return (
    <div ref={bar} className={`action-bar${state}`} role="group" aria-label={label}>
      {children}
      {/* A toggle: its name stays the same and aria-pressed says whether the bar is pinned. */}
      {onPin && <QuietButton className="action-bar-pin" icon={<PinIcon />} label={t.pinToolbar} aria-pressed={pinned} onClick={() => onPin(!pinned)} />}
      {end}
    </div>
  );
}

/** A thin line between two groups of buttons. */
export function ActionBarSeparator() {
  return <span className="action-bar-separator" aria-hidden="true" />;
}

/** Moves the buttons after it to the other end of the bar. */
export function ActionBarSpace() {
  return <span className="action-bar-space" aria-hidden="true" />;
}
