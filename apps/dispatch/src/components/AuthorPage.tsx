import { useEffect, useRef } from 'react';
import { getAuthorPage } from '../lib/articleApi';
import { ApiError } from '@agt/core/lib/client';
import { errorText } from '@agt/core/lib/errors';
import { formatTranslation } from '../translations';
import { ArticleTable } from './ArticleTable';
import type { ArticleListProps } from './ArticleTable';
import { Chip } from '@agt/core/ui/Chip';
import { NavLink } from '@agt/core/ui/NavLink';
import { TitleBar } from '@agt/core/ui/TitleBar';
import { usePagedArticles } from './usePagedArticles';

interface AuthorPageProps extends ArticleListProps {
  id: string;
  readerKey: string;
  onHome: () => void;
}

/**
 * `?author=<member id>` (#10, plan §6): the member's current name and every article of theirs the reader may read,
 * newest first, paged (API-8). A deleted member, or one the reader may read nothing of, has no page (`404`).
 */
export function AuthorPage({ id, readerKey, onHome, ...list }: AuthorPageProps) {
  const { translations: t } = list;
  const headingRef = useRef<HTMLHeadingElement>(null);
  const { state, loadingMore, loadMore } = usePagedArticles(
    t, `${readerKey}|${id}`, (cursor, signal) => getAuthorPage(id, cursor, signal),
  );

  // The title bar takes focus once the page is shown (A11Y-3); so does the heading of a failed page.
  useEffect(() => { if (state.kind === 'error') headingRef.current?.focus(); }, [state.kind]);

  const back = <NavLink href="/" onNavigate={onHome} className="back-link">{t.backToFrontPage}</NavLink>;

  if (state.kind === 'loading' || state.kind === 'idle') return <p className="loading-note" role="status">{t.loadingArticles}</p>;
  if (state.kind === 'error') {
    const missing = state.error instanceof ApiError && state.error.status === 404;
    return (
      <section className="state-panel" aria-labelledby="author-heading">
        <h1 id="author-heading" ref={headingRef} tabIndex={-1}>{t.authorUnavailableHeading}</h1>
        <p role="alert">{missing ? t.authorUnavailable : errorText(state.error, t)}</p>
        <p>{back}</p>
      </section>
    );
  }

  const { author } = state.first;
  return (
    <section className="author-page" aria-labelledby="author-heading">
      <TitleBar id="author-heading" title={author.name} chips={<Chip>{t.authorEyebrow}</Chip>}
        facts={[{ label: t.authorArticleCount, value: author.articleCount }]} />
      <section className="article-section" aria-labelledby="author-articles-heading">
        <h2 id="author-articles-heading">{formatTranslation(t.authorArticlesHeading, { name: author.name })}</h2>
        <ArticleTable {...list} articles={state.items} labelledBy="author-articles-heading" />
        <div role="status">{loadingMore && <p className="loading-note">{t.loadingArticles}</p>}</div>
        {state.cursor && (
          <button className="button button-secondary" type="button" onClick={() => void loadMore()} disabled={loadingMore}>{t.showMoreArticles}</button>
        )}
      </section>
      <p>{back}</p>
    </section>
  );
}
