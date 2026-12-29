/** What the core has to know about the events that use images as their covers. The core does the rest. */
import type { ImagesDefinition } from '@agt/core/server/images';
import { eventHref } from '../src/lib/pages';
import { BACKUP } from './backup';
import type { AppContext } from './context';
import { getEventOfImage } from './repository';

export const IMAGES: ImagesDefinition<AppContext> = {
  ...BACKUP.images!,
  uploadRole: 'Editor',
  content: ({ db }, { targetId }) => {
    const event = getEventOfImage(db, targetId);
    return event && { title: event.name, status: event.status, creatorId: event.submittedBy, url: event.status === 'published' ? eventHref(event.id) : null };
  },
  // Everyone sees the cover of a published event, and nobody but its uploader and the Admin any other.
  readable: ({ db }, { targetId }) => (getEventOfImage(db, targetId)?.status === 'published' ? { url: eventHref(targetId) } : null),
};
