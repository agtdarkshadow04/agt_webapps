/** The search and filters of the questions: in the address, in the Filters dialog and in the API. */
import { coreFieldError } from '@agt/core/lib/errors';
import type { FieldError } from '@agt/core/lib/errors';
import { SEARCH_LIMITS } from '@agt/core/lib/search';
import { isUuidV4 } from '@agt/core/lib/validation';
import { QUESTION_STATUSES } from './questionRules';

/** In the order of the address, with their names in errors. */
const LABELS = {
  /** Words of the question. */
  q: 'The search',
  status: 'The status',
  categoryId: 'The category',
  /** `me` for the member's own questions. */
  author: 'The author',
  /** `open` for those with a report that no Moderator has closed. Only Moderators find any. */
  reports: 'The reports',
};

export type FilterKey = keyof typeof LABELS;
/** Empty for any. */
export type QuestionFilters = Record<FilterKey, string>;

const FILTER_KEYS = Object.keys(LABELS) as FilterKey[];
export const EVERY_QUESTION: QuestionFilters = { q: '', status: '', categoryId: '', author: '', reports: '' };

/** The filters that are set, without the search words. */
export const activeFilters = (filters: QuestionFilters) => FILTER_KEYS.filter((key) => key !== 'q' && filters[key] !== '') as Exclude<FilterKey, 'q'>[];

/** The filters trimmed, and what is wrong with them. */
export function checkFilters(raw: Partial<QuestionFilters>): { filters: QuestionFilters; errors: FieldError[] } {
  const filters = { ...EVERY_QUESTION };
  for (const key of FILTER_KEYS) filters[key] = raw[key]?.trim() ?? '';
  const wrong: Partial<Record<FilterKey, boolean>> = {
    status: filters.status !== '' && !(QUESTION_STATUSES as readonly string[]).includes(filters.status),
    categoryId: filters.categoryId !== '' && !isUuidV4(filters.categoryId),
    author: filters.author !== '' && filters.author !== 'me',
    reports: filters.reports !== '' && filters.reports !== 'open',
  };
  return {
    filters,
    errors: [
      ...(filters.q.length > SEARCH_LIMITS.q ? [coreFieldError('q', 'too_long', LABELS.q, { max: SEARCH_LIMITS.q })] : []),
      ...FILTER_KEYS.filter((key) => wrong[key]).map((key) => coreFieldError(key, 'not_allowed', LABELS[key])),
    ],
  };
}

/** What an address filters by; a filter that makes no sense is left out. */
export function filtersFromParams(params: URLSearchParams): QuestionFilters {
  const { filters, errors } = checkFilters(Object.fromEntries(params));
  for (const { field } of errors) filters[field as FilterKey] = '';
  return filters;
}

export const filterParams = (filters: QuestionFilters): URLSearchParams =>
  new URLSearchParams(FILTER_KEYS.filter((key) => filters[key] !== '').map((key) => [key, filters[key]]));
