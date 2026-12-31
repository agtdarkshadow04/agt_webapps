import { useState } from 'react';
import { loadBookmarks, saveBookmarks } from '../lib/bookmarks';

export interface Bookmarks {
  ids: string[];
  /** Whether the browser has kept the change. If not, nothing changed. */
  change: (update: (ids: string[]) => string[]) => boolean;
}

/** The reader's bookmarks. Each change starts from what is stored, so another tab's are not lost. */
export function useBookmarks(): Bookmarks {
  const [ids, setIds] = useState(loadBookmarks);
  const change = (update: (ids: string[]) => string[]) => {
    const next = update(loadBookmarks());
    try {
      saveBookmarks(next);
    } catch (error: unknown) {
      console.error('Unable to save the bookmarks', error);
      return false;
    }
    setIds(next);
    return true;
  };
  return { ids, change };
}
