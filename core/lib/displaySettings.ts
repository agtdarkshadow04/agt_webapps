/**
 * The reader's display settings, kept in this browser only (FE-3, I18N-4): text size, language and time zone in every
 * app, plus an app's own.
 */
import { CORE_TRANSLATIONS, LOCALES } from './translations';
import type { Locale } from './translations';

export const FONT_SCALES = ['1x', '1.25x', '1.5x', '1.75x', '2x'] as const;
export type FontScale = (typeof FONT_SCALES)[number];

const UTC_OFFSETS = [
  -720, -660, -600, -570, -540, -480, -420, -360, -300, -240, -210,
  -180, -120, -60, 60, 120, 180, 210, 240, 270, 300, 330, 345, 360,
  390, 420, 480, 525, 540, 570, 600, 630, 660, 720, 765, 780, 825, 840,
] as const;

export interface DisplaySettings {
  fontScale: FontScale;
  locale: Locale;
  timeZone: string;
}

export const AUTO_TIME_ZONE = 'Auto';

export function formatUtcOffset(offsetMinutes: number): string {
  const sign = offsetMinutes < 0 ? '-' : '+';
  const absolute = Math.abs(offsetMinutes);
  const hours = String(Math.floor(absolute / 60)).padStart(2, '0');
  const minutes = String(absolute % 60).padStart(2, '0');
  return `UTC${sign}${hours}:${minutes}`;
}

export const TIME_ZONES = [AUTO_TIME_ZONE, ...UTC_OFFSETS.map(formatUtcOffset)];

const FONT_SCALE_SET = new Set<string>(FONT_SCALES);
const LOCALE_SET = new Set<string>(LOCALES.map((locale) => locale.value));
const TIME_ZONE_SET = new Set(TIME_ZONES);

export function browserTimeZone(now = new Date()): string {
  return formatUtcOffset(-now.getTimezoneOffset());
}

export function parseUtcOffset(timeZone: string): number {
  const match = /^UTC([+-])(\d{2}):(\d{2})$/.exec(timeZone);
  if (!match || !TIME_ZONE_SET.has(timeZone)) {
    throw new Error('The timezone must be one of the supported UTC offset zones.');
  }
  const minutes = Number(match[2]) * 60 + Number(match[3]);
  return match[1] === '-' ? -minutes : minutes;
}

export function resolveTimeZone(timeZone: string, now = new Date()): { label: string; offsetMinutes: number } {
  if (timeZone === AUTO_TIME_ZONE) {
    const browserOffset = now.getTimezoneOffset();
    return { label: browserTimeZone(now), offsetMinutes: browserOffset === 0 ? 0 : -browserOffset };
  }
  return { label: timeZone, offsetMinutes: parseUtcOffset(timeZone) };
}

/** Shows the page at the chosen text size, and tells the browser its language. */
export function applyDisplaySettings(settings: DisplaySettings): void {
  const root = document.documentElement;
  root.style.fontSize = `${Number.parseFloat(settings.fontScale) * 100}%`;
  root.lang = settings.locale;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** One app's settings: the shared ones and its own, under one `localStorage` key. */
export interface SettingsStore<Settings extends DisplaySettings> {
  defaults: () => Settings;
  /** Reads a settings file. Throws an error with a text in `locale` when anything in it is wrong. */
  parse: (json: string, locale?: Locale) => Settings;
  /** The saved settings, or the defaults when there are none or they cannot be read. */
  load: () => Settings;
  save: (settings: Settings) => void;
}

/**
 * `readOwn` reads the app's own settings from a saved object and leaves out what it does not know; from an empty object it
 * returns their defaults.
 */
export function createSettingsStore<Own extends object>(
  storageKey: string,
  readOwn: (saved: Record<string, unknown>) => Own,
): SettingsStore<DisplaySettings & Own> {
  const defaults = () => ({ fontScale: '1x' as const, locale: 'en' as const, timeZone: AUTO_TIME_ZONE, ...readOwn({}) });
  const parse = (json: string, locale: Locale = 'en') => {
    const t = CORE_TRANSLATIONS[locale];
    let parsed: unknown;
    try {
      parsed = JSON.parse(json);
    } catch {
      throw new Error(t.invalidSettingsJson);
    }
    if (!isRecord(parsed)) throw new Error(t.settingsJsonObject);
    if (!FONT_SCALE_SET.has(String(parsed.fontScale))) throw new Error(t.unsupportedFontScale);
    if (!LOCALE_SET.has(String(parsed.locale))) throw new Error(t.unsupportedLocale);
    if (!TIME_ZONE_SET.has(String(parsed.timeZone))) throw new Error(t.unsupportedTimezone);
    return {
      fontScale: parsed.fontScale as FontScale,
      locale: parsed.locale as Locale,
      timeZone: parsed.timeZone as string,
      ...readOwn(parsed),
    };
  };
  return {
    defaults,
    parse,
    load: () => {
      try {
        const saved = window.localStorage.getItem(storageKey);
        return saved ? parse(saved) : defaults();
      } catch (error: unknown) {
        console.error('Unable to load the saved display settings', error);
        return defaults();
      }
    },
    save: (settings) => window.localStorage.setItem(storageKey, JSON.stringify(settings)),
  };
}
