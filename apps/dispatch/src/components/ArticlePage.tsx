import { useEffect, useRef, useState } from 'react';
import { agtDate, formatDay, formatReleaseDate } from '../lib/articles';
import type { Article } from '../lib/articles';
import { getArticle } from '../lib/articleApi';
import { ApiError } from '@agt/core/lib/client';
import { downloadArticleMarkdown } from '../lib/download';
import { errorText } from '@agt/core/lib/errors';
import { articleHref, authorHref, writeHref } from '../lib/pages';
import { getManagedArticle } from '../lib/writingApi';
import { formatTranslation } from '../translations';
import type { Translations } from '../translations';
import { Chip } from '@agt/core/ui/Chip';
import { DownloadIcon, PenIcon, PinIcon } from '@agt/core/ui/Icons';
import { SafeImage } from '@agt/core/ui/Markdown';
import { NavLink } from '@agt/core/ui/NavLink';
import { QuietButton, QuietLink } from '@agt/core/ui/QuietButton';
import { Reader } from '@agt/core/ui/Reader';
import type { Fact } from '@agt/core/ui/TitleBar';
import { ShareLinks } from '@agt/core/ui/ShareLinks';

interface ArticlePageProps {
  id: string;
  readerKey: string;
  translations: Translations;
  locale: string;
  /** The reader's UTC offset, for the day an article was updated. */
  offsetMinutes: number;
  showLevel: boolean;
  onHome: () => void;
  onOpenAuthor: (id: string) => void;
  /** `site.publicUrl`, for the share links' address (#10). */
  publicUrl: string | null;
  /** Whether the reader writes (Reporter or above): only then does the page ask which edits they may make (#42). */
  writer: boolean;
  /** Opens the write page of this article. */
  onEdit: (id: string) => void;
  /** Whether the action bar stays below the header, as on the article list. */
  pinToolbar: boolean;
  onPinToolbar: (pinned: boolean) => void;
}

/** What the signed-in writer may do to the article on its page (#42): edit it, propose an edit, or neither. */
type EditOffer = { kind: 'edit' } | { kind: 'propose'; open: boolean } | null;

/**
 * One article (`?article=<id>`, plan §6) on the core's reading page: the title with its category, author, civilization,
 * dates and location, the action bar, the contents pane, the cover image (#9), the body and the share links (#10). An
 * article the reader may not read looks exactly like one that does not exist (`404`).
 */
export function ArticlePage({
  id, readerKey, translations, locale, offsetMinutes, showLevel, onHome, onOpenAuthor, publicUrl, writer, onEdit, pinToolbar, onPinToolbar,
}: ArticlePageProps) {
  const [article, setArticle] = useState<Article | null>(null);
  const [offer, setOffer] = useState<EditOffer>(null);
  const [error, setError] = useState('');
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    setArticle(null);
    setError('');
    getArticle(id, controller.signal).then(setArticle).catch((caught: unknown) => {
      if (controller.signal.aborted) return;
      setError(caught instanceof ApiError && caught.status === 404 ? translations.articleUnavailable : errorText(caught, translations));
    });
    return () => controller.abort();
  }, [id, readerKey]);

  // Edit or Propose an edit, as on the writing lists' cards, for a writer whose actions allow it (#42). The server
  // decides: an article the writer may not handle answers `404` or no such action, and the page shows no button.
  useEffect(() => {
    setOffer(null);
    if (!writer || !article) return;
    const controller = new AbortController();
    getManagedArticle(article.id, controller.signal).then((managed) => {
      if (managed.actions.includes('edit')) setOffer({ kind: 'edit' });
      else if (managed.actions.includes('propose')) setOffer({ kind: 'propose', open: managed.revision !== null });
    }).catch(() => undefined);
    return () => controller.abort();
  }, [article, writer]);

  // The title bar takes focus once the article is shown (A11Y-3); so does the heading of a missing one.
  useEffect(() => {
    if (error) headingRef.current?.focus();
  }, [error]);

  const back = (
    <NavLink href="/" onNavigate={onHome} className="back-link">{translations.backToFrontPage}</NavLink>
  );

  if (error) {
    return (
      <section className="state-panel" aria-labelledby="article-heading">
        <h1 id="article-heading" ref={headingRef} tabIndex={-1}>{translations.articleUnavailableHeading}</h1>
        <p role="alert">{error}</p>
        <p>{back}</p>
      </section>
    );
  }
  if (!article) return <p className="loading-note" role="status">{translations.loadingArticles}</p>;

  const t = translations;
  const { author } = article;
  const facts: Fact[] = [
    {
      label: t.columnAuthor,
      value: author.id
        ? <NavLink href={authorHref(author.id)} onNavigate={() => onOpenAuthor(author.id!)}>{author.name}</NavLink>
        : author.name,
    },
    ...(article.civilization ? [{ label: t.fieldCivilization, value: article.civilization.name }] : []),
    { label: t.earthDate, value: <time dateTime={article.releaseDate}>{formatReleaseDate(article.releaseDate, locale)}</time> },
    { label: t.agtDate, value: agtDate(article.releaseDate) },
    ...(article.location ? [{ label: t.columnLocation, value: article.location }] : []),
    ...(article.lastEditedAt ? [{ label: t.updatedLabel, value: formatDay(article.lastEditedAt, locale, offsetMinutes) }] : []),
  ];

  return (
    <Reader
      t={t}
      id="article-heading"
      title={article.title}
      chips={(
        <>
          <Chip>{article.category.name}</Chip>
          {article.pinned && <Chip tone="info" icon={<PinIcon />}>{t.pinnedLabel}</Chip>}
          {showLevel && <Chip>{formatTranslation(t.levelValue, { level: article.securityLevel })}</Chip>}
        </>
      )}
      facts={facts}
      text={article.body}
      pinned={pinToolbar}
      onPin={onPinToolbar}
      actions={(
        <>
          {offer && (
            <QuietLink icon={<PenIcon />} label={offer.kind === 'edit' ? t.edit : offer.open ? t.editRevision : t.proposeEdit} main
              href={writeHref(article.id)} onNavigate={() => onEdit(article.id)} />
          )}
          <QuietButton icon={<DownloadIcon />} label={t.downloadMarkdown}
            onClick={() => void downloadArticleMarkdown({ ...article, level: article.securityLevel }, publicUrl)} />
        </>
      )}
      cover={article.cover && (
        <figure className="article-cover">
          <SafeImage className="cover-image" src={article.cover.url} alt={article.cover.alt} fallbackAlt={t.coverImage} />
        </figure>
      )}
    >
      <ShareLinks t={t} title={article.title} href={articleHref(article.id)} isPublic={article.securityLevel === 0} publicUrl={publicUrl} />
      <p>{back}</p>
    </Reader>
  );
}
