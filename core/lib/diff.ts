/** What changed between two texts, line by line. */

export interface DiffLine { kind: 'same' | 'removed' | 'added'; text: string }

/** The most pairs of lines that are compared, so that a long text never holds up the page. */
const MAX_PAIRS = 4_000_000;

/**
 * The lines of `before` and `after` in order, each kept, removed or added, from their longest common subsequence. If
 * thousands of lines changed, everything between the first and the last change counts as replaced.
 */
export function lineDiff(before: string, after: string): DiffLine[] {
  const a = before.split('\n');
  const b = after.split('\n');
  // Most changes touch one place: only what is between the equal start and the equal end is compared.
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start += 1;
  let end = 0;
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end += 1;
  const same = (texts: string[]): DiffLine[] => texts.map((text) => ({ kind: 'same', text }));
  return [
    ...same(a.slice(0, start)),
    ...middleDiff(a.slice(start, a.length - end), b.slice(start, b.length - end)),
    ...same(a.slice(a.length - end)),
  ];
}

function middleDiff(a: string[], b: string[]): DiffLine[] {
  const lines: DiffLine[] = [];
  let i = 0;
  let j = 0;
  if (a.length * b.length <= MAX_PAIRS) {
    const lengths = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1));
    for (let row = a.length - 1; row >= 0; row -= 1) {
      for (let column = b.length - 1; column >= 0; column -= 1) {
        lengths[row][column] = a[row] === b[column] ? lengths[row + 1][column + 1] + 1 : Math.max(lengths[row + 1][column], lengths[row][column + 1]);
      }
    }
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) { lines.push({ kind: 'same', text: a[i] }); i += 1; j += 1; }
      else if (lengths[i + 1][j] >= lengths[i][j + 1]) { lines.push({ kind: 'removed', text: a[i] }); i += 1; }
      else { lines.push({ kind: 'added', text: b[j] }); j += 1; }
    }
  }
  while (i < a.length) lines.push({ kind: 'removed', text: a[i++] });
  while (j < b.length) lines.push({ kind: 'added', text: b[j++] });
  return lines;
}

/** Lines to show, or unchanged ones to fold away. */
export interface DiffPart { folded: boolean; lines: DiffLine[] }

/** Folds what did not change, except for `context` lines around each change. */
export function foldUnchanged(lines: DiffLine[], context = 3): DiffPart[] {
  const near = new Uint8Array(lines.length);
  lines.forEach(({ kind }, index) => { if (kind !== 'same') near.fill(1, Math.max(0, index - context), index + context + 1); });
  const parts: DiffPart[] = [];
  lines.forEach((line, index) => {
    const folded = near[index] === 0;
    const last = parts.at(-1);
    if (last?.folded === folded) last.lines.push(line);
    else parts.push({ folded, lines: [line] });
  });
  // A single line takes no less room folded.
  return parts.map((part) => (part.lines.length === 1 ? { ...part, folded: false } : part));
}
