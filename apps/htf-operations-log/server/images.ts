/** What the core has to know about the logs and revisions that show images. The core does the rest. */
import type { ImagesDefinition } from '@agt/core/server/images';
import type { ImageTarget } from '@agt/core/server/repository/uploads';
import type { Db } from '@agt/core/server/sqlite';
import { canSeeLog, isReviewer } from '../src/lib/logRules';
import { logHref } from '../src/lib/pages';
import { BACKUP } from './backup';
import type { AppContext } from './context';
import * as repo from './repository';

/** The log of a use. An image of a revision is not on the published page yet. */
function logOf(db: Db, { targetType, targetId }: ImageTarget) {
  if (targetType === repo.REVISION) {
    const found = repo.getRevisionOfImage(db, targetId);
    return found && { ...found, published: false };
  }
  const log = repo.getLogOfImage(db, targetId);
  return log && { log, authorId: log.authorId, published: log.status === 'published' };
}

export const IMAGES: ImagesDefinition<AppContext> = {
  ...BACKUP.images!,
  uploadRole: 'Traveller',
  content: ({ db }, target) => {
    const found = logOf(db, target);
    return found && { title: found.log.title, status: found.log.status, creatorId: found.authorId, url: found.published ? logHref(found.log.id) : null };
  },
  // Everyone sees what is published. Before that, only who may see the log or the revision.
  readable: ({ db }, target, member) => {
    const found = logOf(db, target);
    if (!found) return null;
    if (found.published) return { url: logHref(found.log.id) };
    if (!member) return null;
    const viewer = { kind: 'member', id: member.id, role: member.role } as const;
    const allowed = target.targetType === repo.REVISION ? isReviewer(viewer) || found.authorId === member.id : canSeeLog(viewer, found.log);
    return allowed ? { url: null } : null;
  },
};
