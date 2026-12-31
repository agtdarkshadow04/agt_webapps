/** What the core has to know about the events that show images. The core does the rest. */
import type { ImagesDefinition } from '@agt/core/server/images';
import { canSeeEvent } from '../src/lib/eventRules';
import { eventHref } from '../src/lib/pages';
import { BACKUP } from './backup';
import type { AppContext } from './context';
import { getEventOfImage } from './repository';

export const IMAGES: ImagesDefinition<AppContext> = {
  ...BACKUP.images!,
  uploadRole: 'Editor',
  adminUploads: true,
  content: ({ db }, { targetId }) => {
    const event = getEventOfImage(db, targetId);
    return event && { title: event.name, status: event.status, creatorId: event.submittedById, url: event.status === 'published' ? eventHref(event.id) : null };
  },
  // Everyone sees the images of a published event. Of any other, only who sees the event.
  readable: ({ db }, { targetId }, viewer) => {
    const event = getEventOfImage(db, targetId);
    return event && (event.status === 'published' || (viewer && canSeeEvent(viewer, event))) ? { url: eventHref(targetId) } : null;
  },
};
