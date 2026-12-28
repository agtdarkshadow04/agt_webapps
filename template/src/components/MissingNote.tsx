import { useEffect, useRef } from 'react';
import { NavLink } from '@agt/core/ui/NavLink';
import type { Translations } from '../translations';

/** In place of a note that does not exist, or no longer does. */
export function MissingNote({ t, onHome }: { t: Translations; onHome: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <section className="state-panel" aria-labelledby="missing-note">
      <h1 id="missing-note" ref={heading} tabIndex={-1}>{t.noteNotFound}</h1>
      <p role="alert">{t['error.not_found']}</p>
      <p><NavLink className="back-link" href="/" onNavigate={onHome}>{t.backToNotes}</NavLink></p>
    </section>
  );
}
