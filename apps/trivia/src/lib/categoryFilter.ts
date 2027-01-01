import type { PublicCategory } from './api';

/** The search of the categories, in the browser, which has them all. It ignores case and accents, and every word has to be there. */

/** Lower case, without accents or extra spaces: "  Écologie " → "ecologie". */
export function normalizeSearch(text: string) {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

export function filterCategories(categories: readonly PublicCategory[], query: string): PublicCategory[] {
  const words = normalizeSearch(query).split(' ').filter(Boolean);
  return categories.filter(({ name, shortName, description }) => {
    const text = normalizeSearch(`${name} ${shortName} ${description}`);
    return words.every((word) => text.includes(word));
  });
}
