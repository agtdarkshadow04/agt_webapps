import { useEffect, useState } from 'react';
import type { MouseEvent } from 'react';
import type { Heading } from '../lib/markdown';
import type { CoreTranslations } from '../lib/translations';

interface Entry extends Heading { entries: Entry[] }

/** The headings as a tree: each one holds the deeper ones that follow it. */
function nested(headings: Heading[]): Entry[] {
  const top: Entry[] = [];
  const open: Entry[] = [];
  for (const heading of headings) {
    const entry: Entry = { ...heading, entries: [] };
    while (open.length > 0 && open[open.length - 1].depth >= heading.depth) open.pop();
    (open[open.length - 1]?.entries ?? top).push(entry);
    open.push(entry);
  }
  return top;
}

interface ContentsPaneProps {
  t: CoreTranslations;
  headings: Heading[];
  /** The id of the heading being read. */
  current: string | null;
  /** A heading was chosen. The browser then moves to it, unless this prevents the event's default. */
  onChoose?: (heading: Heading, event: MouseEvent<HTMLAnchorElement>) => void;
}

/** The nested headings of a text as links, with the current one marked. Nothing at all for a text without headings. */
export function ContentsPane({ t, headings, current, onChoose }: ContentsPaneProps) {
  if (headings.length === 0) return null;
  const list = (entries: Entry[]) => (
    <ol>
      {entries.map((entry) => (
        <li key={entry.id}>
          <a href={`#${encodeURIComponent(entry.id)}`} aria-current={entry.id === current ? 'true' : undefined} 
            onClick={(event) => onChoose?.(entry, event)}>{entry.text}</a>
          {entry.entries.length > 0 && list(entry.entries)}
        </li>
      ))}
    </ol>
  );
  return (
    <nav className="contents-pane" aria-label={t.contents}>
      <h2 aria-hidden="true">{t.contents}</h2>
      {list(nested(headings))}
    </nav>
  );
}

/** The id in the address, such as that of a chosen heading. */
export function addressedId(): string {
  try {
    return decodeURIComponent(window.location.hash.slice(1));
  } catch {
    return '';
  }
}

/** The id of the heading being read: the last one that has reached the place where a chosen heading stops. */
export function useCurrentHeading(headings: Heading[]): string | null {
  const [current, setCurrent] = useState<string | null>(null);
  useEffect(() => {
    let pending = 0;
    const measure = () => {
      pending = 0;
      const shown = headings.flatMap(({ id }) => document.getElementById(id) ?? []);
      const reached = shown
        .filter((element) => element.getBoundingClientRect().top <= Number.parseFloat(getComputedStyle(element).scrollMarginTop) + 8).at(-1);
      let next = reached?.id ?? null;
      // The last headings may never get there. At the end of the page, that is the chosen one, or else the last.
      if (window.scrollY > 0 && window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 4) {
        const below = shown.slice(reached ? shown.indexOf(reached) + 1 : 0);
        next = (below.find(({ id }) => id === addressedId()) ?? below.at(-1))?.id ?? next;
      }
      setCurrent(next);
    };
    const schedule = () => { if (!pending) pending = window.requestAnimationFrame(measure); };
    schedule();
    const events = ['scroll', 'resize', 'hashchange'] as const;
    for (const event of events) window.addEventListener(event, schedule, { passive: true });
    return () => {
      for (const event of events) window.removeEventListener(event, schedule);
      if (pending) window.cancelAnimationFrame(pending);
    };
  }, [headings]);
  return current;
}
