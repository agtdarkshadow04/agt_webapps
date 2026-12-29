import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { ApiError } from '@agt/core/lib/client';
import { formatTimestamp } from '@agt/core/lib/datetime';
import { downloadBlob } from '@agt/core/lib/download';
import { errorText } from '@agt/core/lib/errors';
import { absoluteUploadLinks, fileSlug } from '@agt/core/lib/markdownFile';
import type { MemberSession } from '@agt/core/lib/members';
import { siteBase } from '@agt/core/lib/share';
import { formatTranslation } from '@agt/core/lib/translations';
import { ConfirmDialog } from '@agt/core/ui/Dialog';
import { CheckIcon, DocumentIcon, DownloadIcon, HistoryIcon, LockIcon, PenIcon, PinIcon, TrashIcon } from '@agt/core/ui/Icons';
import { Markdown } from '@agt/core/ui/Markdown';
import { MenuButton } from '@agt/core/ui/MenuButton';
import { QuietButton, QuietLink } from '@agt/core/ui/QuietButton';
import { Reader } from '@agt/core/ui/Reader';
import { ShareLinks } from '@agt/core/ui/ShareLinks';
import { usePageNotices } from '@agt/core/ui/usePageNotices';
import { deleteArticle, flagArticle, getArticle } from '../lib/articleApi';
import { canEdit, isModerator } from '../lib/articles';
import type { Article, FlagAction } from '../lib/articles';
import { articleHref, viewHref } from '../lib/pages';
import type { Translations } from '../translations';
import { ArticleAnswer } from './ArticleAnswer';
import { ArticleChips } from './ArticleChips';
import { TagChip } from './TagChip';
import { MissingArticle } from './MissingArticle';

interface ArticlePageProps {
  t: Translations;
  locale: string;
  offsetMinutes: number;
  id: string;
  /** Counts the changes to tags, after which the article looks different. */
  revision: number;
  member: MemberSession | null;
  pinned: boolean;
  onPin: (pinned: boolean) => void;
  /** `site.publicUrl`, for links that leave the site. */
  publicUrl: string | null;
  /** Whether visitors may read articles of level 0. */
  publicBrowsing: boolean;
  /** Whether the member wants to download articles. */
  downloads: boolean;
  onEdit: () => void;
  onHistory: () => void;
  onDeleted: () => void;
  onHome: () => void;
}

/** One article, on the core's reading page. */
export function ArticlePage({ t, locale, offsetMinutes, id, revision, member, pinned, onPin, publicUrl, publicBrowsing, downloads, onEdit, onHistory, onDeleted, onHome }: ArticlePageProps) {
  const [article, setArticle] = useState<Article | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [asking, setAsking] = useState(false);
  const [creatingPdf, setCreatingPdf] = useState(false);
  const notices = usePageNotices();

  useEffect(() => {
    const controller = new AbortController();
    getArticle(id, controller.signal).then(setArticle)
      .catch((error: unknown) => { if (!controller.signal.aborted) setFailure(error); });
    return () => controller.abort();
  }, [id, revision]);

  async function flag(action: FlagAction) {
    notices.clear();
    try {
      setArticle(await flagArticle(article!, action));
      notices.show('success', t[`done.${action}`]);
    } catch (error) {
      notices.show('error', errorText(error, t));
    }
  }

  async function downloadPdf({ title, body }: Article) {
    notices.show('info', t.creatingPdf);
    setCreatingPdf(true);
    try {
      const { savePdf } = await import('./articlePdf');
      await savePdf(`${fileSlug(article!)}.pdf`, title, <Markdown t={t}>{body}</Markdown>);
      notices.clear();
    } catch {
      notices.show('error', t.pdfFailed);
    } finally {
      setCreatingPdf(false);
    }
  }

  async function remove() {
    setAsking(false);
    try {
      await deleteArticle(article!);
      onDeleted();
    } catch (error) {
      notices.show('error', errorText(error, t));
    }
  }

  if (failure instanceof ApiError && failure.status === 404) return <MissingArticle t={t} onHome={onHome} />;
  if (failure !== null) return <p className="error-note" role="alert">{errorText(failure, t)}</p>;
  if (!article) return <p className="loading-note" role="status">{t.loading}</p>;

  const time = (value: string) => <time dateTime={value}>{formatTimestamp(value, locale, offsetMinutes)}</time>;
  const item = (action: FlagAction, icon: ReactNode) => ({ key: action, icon, label: t[`action.${action}`], onSelect: () => void flag(action) });
  return (
    <>
      <Reader t={t} id="article-title" title={article.title} text={article.body} pinned={pinned} onPin={onPin}
        chips={<><ArticleChips t={t} article={article} />{article.tags.map((tag) => <TagChip key={tag.id} tag={tag} />)}</>}
        facts={[
          { label: t.written, value: <>{time(article.createdAt)} · {article.createdBy}</> },
          ...(article.version > 1 ? [{ label: t.updated, value: <>{time(article.updatedAt)} · {article.updatedBy}</> }] : []),
        ]}
        actions={member && (
          <>
            {canEdit(member, article) && <QuietLink icon={<PenIcon />} label={t.editArticle} main href={viewHref({ kind: 'write', id })} onNavigate={onEdit} />}
            <QuietLink icon={<HistoryIcon />} label={t.history} href={viewHref({ kind: 'history', id })} onNavigate={onHistory} />
            {downloads && (
              <>
                <QuietButton icon={<DownloadIcon />} label={t.downloadMarkdown} onClick={() => downloadBlob(
                  new Blob([absoluteUploadLinks(article.body, siteBase(publicUrl, window.location.origin))], { type: 'text/markdown;charset=utf-8' }), `${fileSlug(article)}.md`)} />
                <QuietButton icon={<DocumentIcon />} label={t.downloadPdf} disabled={creatingPdf} onClick={() => void downloadPdf(article)} />
              </>
            )}
            {isModerator(member) && (
              <MenuButton label={t.moreActions} groups={[
                [
                  item(article.pinned ? 'unpin' : 'pin', <PinIcon />),
                  item(article.protected ? 'unprotect' : 'protect', <LockIcon />),
                  item(article.verified ? 'unverify' : 'verify', <CheckIcon />),
                ],
                [{ key: 'delete', icon: <TrashIcon />, label: t.deleteArticle, danger: true, onSelect: () => setAsking(true) }],
              ]} />
            )}
          </>
        )}>
        {member && <ArticleAnswer t={t} articleId={id} />}
        <ShareLinks t={t} title={article.title} href={articleHref(id)} isPublic={article.securityLevel === 0 && publicBrowsing} publicUrl={publicUrl} />
      </Reader>
      {asking && (
        <ConfirmDialog title={t.deleteArticle} text={formatTranslation(t.confirmDeleteArticle, { title: article.title })} confirmLabel={t.deleteArticle}
          cancelLabel={t.cancel} onConfirm={() => void remove()} onCancel={() => setAsking(false)} />
      )}
    </>
  );
}
