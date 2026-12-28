// The messages of the page, which the notification bar below the header shows: what an action did, or why it failed.

export type NoticeKind = 'info' | 'success' | 'warning' | 'error';

export interface Notice {
  id: number;
  /** The part of the page it comes from. A part has one message at a time: a new one replaces it. */
  source: string;
  kind: NoticeKind;
  /** Translated. */
  text: string;
}

let notices: readonly Notice[] = [];
let lastId = 0;
const listeners = new Set<() => void>();

function set(next: readonly Notice[]): void {
  if (next.length === notices.length && next.every((notice, index) => notice === notices[index])) return;
  notices = next;
  for (const listener of listeners) listener();
}

export const currentNotices = (): readonly Notice[] => notices;

export function subscribeNotices(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function showNotice(source: string, kind: NoticeKind, text: string): void {
  lastId += 1;
  set([...notices.filter((notice) => notice.source !== source), { id: lastId, source, kind, text }]);
}

export function dismissNotice(id: number): void {
  set(notices.filter((notice) => notice.id !== id));
}

/** Clears the messages of one part, or of the whole page: an app calls it so when another page opens. */
export function clearNotices(source?: string): void {
  set(source === undefined ? [] : notices.filter((notice) => notice.source !== source));
}
