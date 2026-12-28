import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';

export interface Fact {
  label: string;
  value: ReactNode;
}

export interface TitleBarProps {
  /** The title's id, which names the page's area (`aria-labelledby`). */
  id: string;
  /** Shown as its author wrote it, never in capitals. */
  title: string;
  /** Status, level, category: `Chip`s. */
  chips?: ReactNode;
  /** Authors, dates and the like, each with its label. */
  facts?: Fact[];
}

/** The head of a page: the large title with nothing above it, then its chips, then a row of facts. A new page moves focus to it. */
export function TitleBar({ id, title, chips, facts = [] }: TitleBarProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <header className="title-bar">
      <h1 id={id} ref={heading} className="title-bar-title" tabIndex={-1}>{title}</h1>
      {chips && <div className="chips">{chips}</div>}
      {facts.length > 0 && (
        <dl className="title-bar-facts">
          {facts.map((fact) => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}
        </dl>
      )}
    </header>
  );
}
