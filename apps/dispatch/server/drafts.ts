/**
 * What the core has to know about private drafts: an Editor's change of an article that others already have, and a proposed edit's
 * change after it was submitted. An article that is still a draft saves itself, and needs none.
 */
import { parseUploadUrl } from '@agt/core/lib/uploads';
import { defineDrafts } from '@agt/core/server/drafts';
import { uploadIdsInMarkdown, uploadIdsInUrl } from '@agt/core/server/markdownUploads';
import { allowedArticleActions } from '../src/lib/articleRules';
import { writeHref } from '../src/lib/pages';
import type { AppContext } from './context';
import { getArticleRecord } from './repository';
import { DraftContentSchema } from './schemas';

export const DRAFTS = defineDrafts({
  role: 'Reporter',
  content: DraftContentSchema,
  images: ({ body, coverUpload, coverUrl }) => {
    const cover = parseUploadUrl(coverUpload);
    return [...new Set([...uploadIdsInMarkdown(body), ...(cover ? [cover.id] : []), ...(coverUrl ? uploadIdsInUrl(coverUrl) : [])])];
  },
  // A proposed edit that waits keeps an Editor from saving theirs, not from writing on.
  mayChange: ({ db }: AppContext, member, id) => {
    const article = getArticleRecord(db, id);
    if (!article) return false;
    const actions = allowedArticleActions({ kind: 'member', id: member.id, role: member.role, level: member.securityLevel }, article,
      { revision: null, deletionRequested: false });
    return actions.includes('edit') || actions.includes('propose');
  },
  url: ({ targetId }) => writeHref(targetId),
});
