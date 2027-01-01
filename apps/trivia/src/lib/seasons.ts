/** A ranked season as the Admin plans it. The server and the dashboard both check with this. */
import { coreFieldError } from '@agt/core/lib/errors';
import { errorsOf, lengthOf } from '@agt/core/lib/validation';
import type { FieldError } from './errors';

/** In characters. */
export const SEASON_NAME_MAX = 80;

export interface SeasonInput {
  name: string;
  /** Times in UTC, as ISO 8601. */
  startsAt: string;
  /** The first moment after it. */
  endsAt: string;
}

export const SEASON_STATUSES = ['upcoming', 'running', 'finished'] as const;
export type SeasonStatus = (typeof SEASON_STATUSES)[number];

export interface AdminSeason extends SeasonInput {
  id: string;
  version: number;
  status: SeasonStatus;
}

export function seasonStatus({ startsAt, endsAt }: Pick<SeasonInput, 'startsAt' | 'endsAt'>, now: Date): SeasonStatus {
  const at = now.toISOString();
  if (at < startsAt) return 'upcoming';
  return at < endsAt ? 'running' : 'finished';
}

const LABELS: Record<keyof SeasonInput, string> = { name: 'The name', startsAt: 'The start', endsAt: 'The end' };
const MESSAGES = {
  not_after_start: 'The end must be after the start.',
  in_the_past: 'This must not be in the past.',
  season_overlap: 'This overlaps another season.',
  locked: 'This can no longer change: the season has started.',
} as const;
export const seasonError = (field: keyof SeasonInput, code: keyof typeof MESSAGES, params?: { name: string }): FieldError =>
  ({ field, code, message: MESSAGES[code], ...(params && { params }) });

const UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?Z$/;

/** The season as it is stored, and what is wrong with it on its own. What it may still change and what it overlaps, the server adds. */
export function checkSeason(raw: SeasonInput): { season: SeasonInput; errors: FieldError[] } {
  const name = raw.name.trim();
  const time = (field: 'startsAt' | 'endsAt') => {
    const at = UTC.test(raw[field]) ? Date.parse(raw[field]) : Number.NaN;
    if (!Number.isNaN(at)) return { at: new Date(at).toISOString(), error: null };
    return { at: raw[field], error: coreFieldError(field, raw[field] ? 'invalid_format' : 'required', LABELS[field]) as FieldError };
  };
  const start = time('startsAt');
  const end = time('endsAt');
  const nameError = name ? null : coreFieldError('name', 'required', LABELS.name) as FieldError;
  return {
    season: { name, startsAt: start.at, endsAt: end.at },
    errors: errorsOf(
      nameError ?? (lengthOf(name) > SEASON_NAME_MAX ? coreFieldError('name', 'too_long', LABELS.name, { max: SEASON_NAME_MAX }) as FieldError : null),
      start.error,
      end.error ?? (!start.error && end.at <= start.at ? seasonError('endsAt', 'not_after_start') : null),
    ),
  };
}
