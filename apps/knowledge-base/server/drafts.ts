/** What the core has to know about the drafts of articles. */
import { parseUploadUrl } from '@agt/core/lib/uploads';
import { defineDrafts } from '@agt/core/server/drafts';
import { roleAtLeast } from '../src/lib/api';
import { canEdit } from '../src/lib/articles';
import { viewHref } from '../src/lib/pages';
import type { AppContext } from './context';
import { getArticle, imagesOf } from './repository';
import { DraftContentSchema } from './schemas';

export const DRAFTS = defineDrafts({
  role: 'Editor',
  content: DraftContentSchema,
  images: ({ body, thumbnail }) => imagesOf(body, parseUploadUrl(thumbnail)?.id ?? null),
  mayChange: ({ db }: AppContext, member, id) => {
    const article = getArticle(db, id, member.securityLevel);
    return article !== null && roleAtLeast(member.role, 'Editor') && canEdit(member, article);
  },
  url: ({ id, targetId }) => viewHref({ kind: 'write', id: targetId, ...(targetId === null && { draft: id }) }),
});
