/** What the core has to know about the notes that use images. The core does the rest. */
import type { ImagesDefinition } from '@agt/core/server/images';
import { noteHref } from '../src/lib/pages';
import { BACKUP } from './backup';
import type { AppContext } from './context';
import { getNote } from './repository';

export const IMAGES: ImagesDefinition<AppContext> = {
  ...BACKUP.images!,
  uploadRole: 'Editor',
  content: ({ db }, { targetId }) => {
    const note = getNote(db, targetId);
    return note && { title: note.title, status: 'published', creatorId: note.author.id, url: noteHref(note.id) };
  },
  // This decides who may see the image: everyone reads every note.
  readable: ({ db }, { targetId }) => (getNote(db, targetId) ? { url: noteHref(targetId) } : null),
};
