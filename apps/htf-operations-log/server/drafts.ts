/**
 * What the core has to know about private drafts: what a member has written and not saved yet in a log that others already
 * have, or for a change that they propose. A log that is still a draft saves itself, and needs none.
 */
import { parseUploadUrl } from '@agt/core/lib/uploads';
import { defineDrafts } from '@agt/core/server/drafts';
import { allowedLogActions } from '../src/lib/logRules';
import { viewHref } from '../src/lib/pages';
import type { AppContext } from './context';
import { getManagedLog } from './repository/writing';
import { DraftContentSchema } from './schemas';

export const DRAFTS = defineDrafts({
  role: 'Traveller',
  content: DraftContentSchema,
  images: ({ images }) => [...new Set(images.map(({ url }) => parseUploadUrl(url)?.id).filter((id) => id !== undefined))],
  // A proposed change that waits keeps others from saving theirs, not from writing on.
  mayChange: ({ db }: AppContext, { id: memberId, role }, id) => {
    const log = getManagedLog(db, id);
    const actions = log ? allowedLogActions({ kind: 'member', id: memberId, role }, log) : [];
    return actions.includes('edit') || actions.includes('revise');
  },
  url: ({ targetId }) => viewHref({ kind: 'write', id: targetId }),
});
