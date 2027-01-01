import { formatNumber } from '../lib/format';
import type { DailyStreak } from '../lib/daily';
import type { Translations } from '../translations';

/** A few numbers side by side, each with its name. */
export function Numbers({ items }: { items: [label: string, value: string][] }) {
  return <dl className="numbers">{items.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}

export const Streak = ({ t, locale, streak }: { t: Translations; locale: string; streak: DailyStreak }) => (
  <Numbers items={[[t.streakCurrent, formatNumber(streak.current, locale)], [t.streakBest, formatNumber(streak.best, locale)]]} />
);
