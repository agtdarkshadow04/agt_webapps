/** What the core needs to know about the articles that use images (#9, docs/PLAN.md §5.2, SEC-9). The core does the rest. */
import type { ImagesDefinition } from '@agt/core/server/images';
import type { ImageTarget } from '@agt/core/server/repository/uploads';
import type { Db } from '@agt/core/server/sqlite';
import { canSeeArticle } from '../src/lib/articleRules';
import { articleHref, writeHref } from '../src/lib/pages';
import type { AppContext } from './context';
import * as repo from './repository';

/** The article of a use, and who created what uses the image: the article, or the open edit proposed to it (`revision`). */
function articleOf(db: Db, { targetType, targetId }: ImageTarget): { article: repo.ArticleRecord; creatorId: string | null; draftEdit: boolean } | null {
  const revision = targetType === 'revision' ? repo.getRevisionOrigin(db, targetId) : null;
  const article = repo.getArticleRecord(db, revision?.articleId ?? targetId);
  return article && { article, creatorId: revision ? revision.authorId : article.author.id, draftEdit: revision?.status === 'draft' };
}

/** An image in a proposed edit is not on the published page yet. */
const isPublished = (target: ImageTarget, article: repo.ArticleRecord) =>
  target.targetType === 'article' && article.status === 'published' && article.deletedAt === null;

export const IMAGES: ImagesDefinition<AppContext> = {
  uploadRole: 'Reporter',
  content: (context, target) => {
    const found = articleOf(context.db, target);
    if (!found) return null;
    const { article, creatorId } = found;
    return {
      title: article.title, status: article.deletedAt === null ? article.status : 'deleted', creatorId,
      url: isPublished(target, article) ? articleHref(article.id) : null,
    };
  },
  // Readers see what is published within their level; everyone else needs the writing pages (`canSeeArticle()`).
  readable: (context, target, viewer) => {
    const found = articleOf(context.db, target);
    if (!found) return null;
    const { article } = found;
    if (isPublished(target, article) && article.securityLevel !== null && article.securityLevel <= (viewer?.securityLevel ?? 0)) {
      return { url: articleHref(article.id) };
    }
    // A proposed edit that is not submitted yet is its author's alone, like a draft.
    if (found.draftEdit && viewer?.id !== found.creatorId) return null;
    if (!viewer || !canSeeArticle({ kind: 'member', id: viewer.id, role: viewer.role, level: viewer.securityLevel }, article)) return null;
    return { url: article.deletedAt === null ? writeHref(article.id) : null };
  },
  unlink: repo.removeCovers,
};
