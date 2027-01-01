/**
 * The pages and their addresses: `/` with the archive's search and filters (`?traveller=<name>` alone is a traveller's
 * page), `?log=<id>`, `?page=write` with the `id` of a log to change, `?page=timeline`, `?page=stats` (a dialog over the
 * archive), `?page=login`, `?page=images` and `?page=drafts`. The filters `status` and `author` are for members.
 */
import type { MemberRole } from '@agt/core/lib/members';
import { roleAtLeast } from './api';
import { EVERY_LOG, filterParams, filtersFromParams } from './logSearch';
import type { LogFilters, NamePage } from './logSearch';

const PAGES = ['timeline', 'stats', 'login', 'images', 'drafts'] as const;

export type View =
  | { kind: 'home'; filters: LogFilters }
  | { kind: 'log'; id: string }
  /** A new log, or one to change. */
  | { kind: 'write'; id: string | null }
  | { kind: (typeof PAGES)[number] };

const home = (filters: Partial<LogFilters>): View => ({ kind: 'home', filters: { ...EVERY_LOG, ...filters } });
export const HOME = home({});
export const MY_LOGS = home({ author: 'me' });
/** The member's logs that are still drafts. */
export const NOT_SUBMITTED = home({ author: 'me', status: 'draft' });
export const SENT_BACK = home({ author: 'me', status: 'changes_requested' });
export const TO_REVIEW = home({ status: 'submitted' });

/** The addresses that 1.x had for lists that are filters now. */
const FORMER_PAGES: Record<string, View> = { 'my-logs': MY_LOGS, review: TO_REVIEW, manage: home({ status: 'any' }) };

export const logHref = (id: string): string => `?log=${encodeURIComponent(id)}`;

export const nameView = ({ kind, name }: NamePage): View => home({ [kind]: name });

export function viewHref(view: View): string {
  switch (view.kind) {
    case 'home': {
      const params = filterParams(view.filters);
      return params.size > 0 ? `/?${params}` : '/';
    }
    case 'log': return logHref(view.id);
    case 'write': return view.id ? `?page=write&id=${encodeURIComponent(view.id)}` : '?page=write';
    default: return `?page=${view.kind}`;
  }
}

/** The page of an address; an unknown one is the archive. */
export function viewFromSearch(search: string): View {
  const params = new URLSearchParams(search);
  const log = params.get('log');
  if (log) return { kind: 'log', id: log };
  const name = params.get('page') ?? '';
  if (name === 'write') return { kind: 'write', id: params.get('id') };
  const page = PAGES.find((known) => known === name);
  return page ? { kind: page } : FORMER_PAGES[name] ?? home(filtersFromParams(params));
}

/** Every member writes; Archivists and Managers also review. */
export const canReview = (member: { role: MemberRole } | null | undefined): boolean => member != null && roleAtLeast(member.role, 'Archivist');
