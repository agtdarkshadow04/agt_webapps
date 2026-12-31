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
  /** While the page is a form: its main fields and buttons, in place of the title, which only screen readers then get. */
  fields?: ReactNode;
  /** Enter in one of `fields`. */
  onSubmit?: () => void;
  /** Status, level, category: `Chip`s. */
  chips?: ReactNode;
  /** Authors, dates and the like, each with its label. */
  facts?: Fact[];
  /** The title's level: 2 below another title, as in the dashboard. */
  level?: 1 | 2;
}

/**
 * The head of a page: the large title with nothing above it, or the fields to edit it, then its chips, then a row of
 * facts. A new page moves focus to the title.
 */
export function TitleBar({ id, title, fields, onSubmit, chips, facts = [], level = 1 }: TitleBarProps) {
  const Heading = `h${level}` as const;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <header className="title-bar">
      <Heading id={id} ref={heading} className={fields ? 'sr-only' : 'title-bar-title'} tabIndex={-1}>{title}</Heading>
      {fields && (
        <form className="title-bar-fields" noValidate aria-labelledby={id} onSubmit={(event) => { event.preventDefault(); onSubmit?.(); }}>
          {fields}
          {/* With more than one text field, Enter needs a button to press. It comes after any that the app has. */}
          <button type="submit" hidden />
        </form>
      )}
      {chips && <div className="chips">{chips}</div>}
      {facts.length > 0 && (
        <dl className="title-bar-facts">
          {facts.map((fact) => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}
        </dl>
      )}
    </header>
  );
}
