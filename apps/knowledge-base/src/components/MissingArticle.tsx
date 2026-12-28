import { useEffect, useRef } from 'react';
import { NavLink } from '@agt/core/ui/NavLink';
import type { Translations } from '../translations';

/** In place of an article that does not exist, or that is above the reader's level: the page does not say which. */
export function MissingArticle({ t, onHome }: { t: Translations; onHome: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <section className="state-panel" aria-labelledby="missing-article">
      <h1 id="missing-article" ref={heading} tabIndex={-1}>{t.articleNotFound}</h1>
      <p role="alert">{t.articleUnavailable}</p>
      <p><NavLink className="back-link" href="/" onNavigate={onHome}>{t.backToArticles}</NavLink></p>
    </section>
  );
}
