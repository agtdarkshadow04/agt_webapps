import { EVERY_QUESTION, filterParams, filtersFromParams } from './questionFilters';
import type { QuestionFilters } from './questionFilters';

/** The pages whose address has only their name. */
const SIMPLE = ['daily', 'ranked', 'scores', 'login', 'images'] as const;
type Simple = (typeof SIMPLE)[number];

/**
 * The pages and their addresses: `/`, `?category=<short name>`, `?question=<id>`, and `?page=` with `play` (the categories, with their
 * search `&q=`), `questions` (with its filters), `write` (`&id=` to edit), `daily`, `ranked`, `scores`, `login` or `images`.
 */
export type View =
  | { kind: 'home' }
  | { kind: 'play'; q: string }
  | { kind: 'category'; shortName: string }
  | { kind: 'questions'; filters: QuestionFilters }
  | { kind: 'question'; id: string }
  /** A new question, without an ID. */
  | { kind: 'write'; id: string | null }
  | { kind: Simple };

export const HOME: View = { kind: 'home' };
/** All the categories. */
export const PLAY: View = { kind: 'play', q: '' };

/** The questions that the member works on. */
export const QUESTIONS: View = { kind: 'questions', filters: EVERY_QUESTION };

export const categoryHref = (shortName: string): string => `?category=${encodeURIComponent(shortName)}`;
export const questionHref = (id: string): string => `?question=${encodeURIComponent(id)}`;

export function viewHref(view: View): string {
  switch (view.kind) {
    case 'home': return '/';
    case 'play': return `?${new URLSearchParams({ page: 'play', ...(view.q && { q: view.q }) })}`;
    case 'category': return categoryHref(view.shortName);
    case 'questions': return `?${new URLSearchParams([['page', 'questions'], ...filterParams(view.filters)])}`;
    case 'question': return questionHref(view.id);
    case 'write': return `?${new URLSearchParams({ page: 'write', ...(view.id && { id: view.id }) })}`;
    default: return `?page=${view.kind}`;
  }
}

/** The page of an address; an unknown one is the home page. */
export function viewFromSearch(search: string): View {
  const params = new URLSearchParams(search);
  const category = params.get('category');
  if (category) return { kind: 'category', shortName: category };
  const question = params.get('question');
  if (question) return { kind: 'question', id: question };
  const page = params.get('page');
  if (page === 'play') return { kind: 'play', q: params.get('q') ?? '' };
  if (page === 'questions') return { kind: 'questions', filters: filtersFromParams(params) };
  if (page === 'write') return { kind: 'write', id: params.get('id') || null };
  const simple = SIMPLE.find((name) => name === page);
  return simple ? { kind: simple } : HOME;
}
