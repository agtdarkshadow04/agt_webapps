// The page that has something to lose, such as unsaved writing, is asked before another one shows.

/** `true` keeps the reader where they are, while the page saves or asks. `leave` then goes on. */
export type Hold = (leave: () => void) => boolean;

let current: Hold | null = null;

/** Has the page asked from now on, until the function that this returns is called. */
export function holdPage(hold: Hold): () => void {
  current = hold;
  return () => { if (current === hold) current = null; };
}

/** Whether the page keeps the reader for now. */
export const isHeld = (leave: () => void): boolean => current?.(leave) ?? false;

/** Goes on, now or once the page lets the reader go. */
export function leavePage(leave: () => void): void {
  if (!isHeld(leave)) leave();
}
