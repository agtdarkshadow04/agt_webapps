// The page that has something to lose, such as unsaved writing, is asked before another one shows.

/** `true` keeps the reader where they are, while the page saves or asks. `leave` then goes on. */
export type Hold = (leave: () => void) => boolean;

let holds: Hold[] = [];

/** Has the page asked from now on, until the function that this returns is called. Each part of a page that holds something is asked. */
export function holdPage(hold: Hold): () => void {
  holds = [hold, ...holds];
  return () => { holds = holds.filter((other) => other !== hold); };
}

/** Whether the page keeps the reader for now. */
export const isHeld = (leave: () => void): boolean => holds.some((hold) => hold(leave));

/** Goes on, now or once the page lets the reader go. */
export function leavePage(leave: () => void): void {
  if (!isHeld(leave)) leave();
}
