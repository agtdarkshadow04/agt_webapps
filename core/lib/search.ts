/** The words of a search, for the server's full-text index and the search field. */

/** The longest search, and how many of its words count. */
export const SEARCH_LIMITS = { q: 200, words: 20 } as const;

/**
 * The FTS5 query of the search words: each word quoted as a prefix (`"word"*`), all of them required, so FTS5's own
 * syntax (operators, columns, parentheses) never reaches the index. Null when the text has no word.
 */
export function ftsQuery(q: string): string | null {
  const words = q.normalize('NFKC').split(/[^\p{L}\p{N}]+/u).filter(Boolean).slice(0, SEARCH_LIMITS.words);
  return words.length > 0 ? words.map((word) => `"${word}"*`).join(' ') : null;
}
