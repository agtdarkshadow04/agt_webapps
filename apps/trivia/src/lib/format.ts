/** Numbers in the reader's language. */
export const formatNumber = (value: number, locale: string): string => new Intl.NumberFormat(locale).format(value);

/** A number with every decimal that its writer gave it, and its unit: `9,8 m/s²`. */
export function formatAmount(value: number, unit: string, locale: string): string {
  const text = new Intl.NumberFormat(locale, { maximumFractionDigits: 12 }).format(value);
  return unit ? `${text} ${unit}` : text;
}

/** `percent` is 0 to 100. */
export const formatPercent = (percent: number, locale: string): string =>
  new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 }).format(percent / 100);
