import { useEffect, useState } from 'react';
import { formatTranslation } from '@agt/core/lib/translations';
import type { CategoryStats } from '../lib/api';
import { formatNumber, formatPercent } from '../lib/format';
import { getMemberStats } from '../lib/quizApi';
import type { Translations } from '../translations';

/** The signed-in member's best result in a category, by its ID, as a sentence; null if they have none. */
export function useBestScores(t: Translations, locale: string, signedIn: boolean): (categoryId: string) => string | null {
  const [stats, setStats] = useState<CategoryStats[]>([]);
  useEffect(() => {
    setStats([]);
    if (!signedIn) return undefined;
    const controller = new AbortController();
    // Without it, only this sentence is missing.
    getMemberStats(controller.signal).then(({ categories }) => setStats(categories)).catch(() => undefined);
    return () => controller.abort();
  }, [signedIn]);
  return (categoryId) => {
    const found = stats.find((category) => category.categoryId === categoryId);
    return found ? formatTranslation(t.personalBest, { percent: formatPercent(found.bestPercent, locale), plays: formatNumber(found.plays, locale) }) : null;
  };
}
