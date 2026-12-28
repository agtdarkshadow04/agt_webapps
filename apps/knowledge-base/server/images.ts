/** What the core has to know about the articles that use images. The core does the rest. */
import type { ImagesDefinition } from '@agt/core/server/images';
import type { ImageTarget } from '@agt/core/server/repository/uploads';
import type { Db } from '@agt/core/server/sqlite';
import { articleHref } from '../src/lib/pages';
import { BACKUP } from './backup';
import { SETTINGS } from './context';
import type { AppContext } from './context';
import { ARTICLE, articleUse, parseHistoryTarget } from './repository';

/** The article of a use, and the level its earlier versions had if only those show the image. */
function usedBy(db: Db, { targetType, targetId }: ImageTarget) {
  const earlier = targetType === ARTICLE ? null : parseHistoryTarget(targetId);
  const article = articleUse(db, earlier?.id ?? targetId);
  return article && { article, earlierLevel: earlier?.level ?? null };
}

export const IMAGES: ImagesDefinition<AppContext> = {
  ...BACKUP.images!,
  uploadRole: 'Editor',
  content: ({ db }, target) => {
    const used = usedBy(db, target);
    return used && { title: used.article.title, status: used.earlierLevel === null ? 'published' : 'earlier', creatorId: used.article.creatorId, url: articleHref(used.article.id) };
  },
  // This decides who may see the image. Earlier versions are for members, who read those up to their own level.
  readable: (context, target, viewer) => {
    const used = usedBy(context.db, target);
    if (!used || (viewer ? viewer.securityLevel : 0) < used.article.securityLevel) return null;
    if (viewer ? viewer.securityLevel < (used.earlierLevel ?? 0) : used.earlierLevel !== null || !SETTINGS.setting(context, 'access.allowPublicBrowsing')) return null;
    return { url: articleHref(used.article.id) };
  },
};
