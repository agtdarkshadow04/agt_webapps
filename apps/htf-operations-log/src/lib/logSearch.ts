/** The search and filters of the archive: in the address, in the Filters dialog and in the API. */
import { isIsoDate } from '@agt/core/lib/datetime';
import { coreFieldError } from '@agt/core/lib/errors';
import type { FieldError } from '@agt/core/lib/errors';
import { SEARCH_LIMITS } from '@agt/core/lib/search';
import { EVENT_TYPES, SIGNIFICANCES, canonicalGalaxy } from './logFields';
import { LOG_STATUSES } from './logRules';

/** In the order of the address, with their names in errors. */
const LABELS = {
  /** Words of the title, the text, the places and the names. */
  q: 'The search',
  eventType: 'The event type',
  significance: 'The significance',
  galaxy: 'The galaxy',
  region: 'The region',
  system: 'The system',
  /** Who reported the log or is mentioned in it. */
  traveller: 'The traveller',
  civilization: 'The civilization',
  /** The first and the last start date, `YYYY-MM-DD`. */
  from: 'The first date',
  to: 'The last date',
  /** For members only, as is `author`: the logs in a status, or `any` for every log they may see. */
  status: 'The status',
  /** `me` for the member's own logs. */
  author: 'The author',
};

export type FilterKey = keyof typeof LABELS;
/** Empty for any. */
export type LogFilters = Record<FilterKey, string>;

export const FILTER_KEYS = Object.keys(LABELS) as FilterKey[];
export const MAX_NAME = 100;
export const STATUS_FILTERS = [...LOG_STATUSES, 'any'] as const;

export const EVERY_LOG = Object.fromEntries(FILTER_KEYS.map((key) => [key, ''])) as LogFilters;

/** The filters that are set, without the search words. */
export const activeFilters = (filters: LogFilters) => FILTER_KEYS.filter((key) => key !== 'q' && filters[key] !== '');

/** Whether the filters ask for more than the published logs, which only a member gets. */
export const isMembersOnly = ({ status, author }: LogFilters): boolean => status !== '' || author !== '';

/** The filters trimmed, the galaxy as it is spelled, and what is wrong with them. */
export function checkFilters(raw: Partial<LogFilters>): { filters: LogFilters; errors: FieldError[] } {
  const filters = { ...EVERY_LOG };
  for (const key of FILTER_KEYS) filters[key] = raw[key]?.trim() ?? '';
  const errors: FieldError[] = [];
  const fail = (key: FilterKey, code: Parameters<typeof coreFieldError>[1], max?: number) =>
    errors.push(coreFieldError(key, code, LABELS[key], max === undefined ? undefined : { max }));
  if (filters.q.length > SEARCH_LIMITS.q) fail('q', 'too_long', SEARCH_LIMITS.q);
  for (const key of ['region', 'system', 'traveller', 'civilization'] as const) if (filters[key].length > MAX_NAME) fail(key, 'too_long', MAX_NAME);
  if (filters.eventType && !(EVENT_TYPES as readonly string[]).includes(filters.eventType)) fail('eventType', 'not_allowed');
  if (filters.significance && !(SIGNIFICANCES as readonly string[]).includes(filters.significance)) fail('significance', 'not_allowed');
  if (filters.status && !(STATUS_FILTERS as readonly string[]).includes(filters.status)) fail('status', 'not_allowed');
  if (filters.author && filters.author !== 'me') fail('author', 'not_allowed');
  const galaxy = canonicalGalaxy(filters.galaxy);
  if (galaxy) filters.galaxy = galaxy;
  else if (filters.galaxy) fail('galaxy', 'not_allowed');
  for (const key of ['from', 'to'] as const) if (filters[key] && !isIsoDate(filters[key])) fail(key, 'invalid_format');
  if (isIsoDate(filters.from) && isIsoDate(filters.to) && filters.to < filters.from) fail('to', 'out_of_range');
  return { filters, errors };
}

/** What an address filters by; a filter that makes no sense is left out. */
export function filtersFromParams(params: URLSearchParams): LogFilters {
  const { filters, errors } = checkFilters(Object.fromEntries(params));
  for (const { field } of errors) filters[field as FilterKey] = '';
  return filters;
}

export const filterParams = (filters: LogFilters): URLSearchParams =>
  new URLSearchParams(FILTER_KEYS.filter((key) => filters[key] !== '').map((key) => [key, filters[key]]));

/** The page of a traveller or a civilization is the archive filtered by that name alone. */
export interface NamePage { kind: 'traveller' | 'civilization'; name: string }

export function namePageOf(filters: LogFilters): NamePage | null {
  const [kind, ...others] = activeFilters(filters);
  return !filters.q && others.length === 0 && (kind === 'traveller' || kind === 'civilization') ? { kind, name: filters[kind] } : null;
}
