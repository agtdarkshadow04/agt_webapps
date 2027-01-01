/** The pages whose address has only their name. */
const SIMPLE = ['daily', 'ranked', 'scores', 'login', 'images'] as const;
type Simple = (typeof SIMPLE)[number];

/**
 * The pages and their addresses: `/`, `?category=<short name>`, and `?page=` with `play` (the categories, with their search `&q=`),
 * `daily`, `ranked`, `scores`, `login` or `images`.
 */
export type View =
  | { kind: 'home' }
  | { kind: 'play'; q: string }
  | { kind: 'category'; shortName: string }
  | { kind: Simple };

export const HOME: View = { kind: 'home' };
/** All the categories. */
export const PLAY: View = { kind: 'play', q: '' };

export const categoryHref = (shortName: string): string => `?category=${encodeURIComponent(shortName)}`;

export function viewHref(view: View): string {
  switch (view.kind) {
    case 'home': return '/';
    case 'play': return `?${new URLSearchParams({ page: 'play', ...(view.q && { q: view.q }) })}`;
    case 'category': return categoryHref(view.shortName);
    default: return `?page=${view.kind}`;
  }
}

/** The page of an address; an unknown one is the home page. */
export function viewFromSearch(search: string): View {
  const params = new URLSearchParams(search);
  const category = params.get('category');
  if (category) return { kind: 'category', shortName: category };
  const page = params.get('page');
  if (page === 'play') return { kind: 'play', q: params.get('q') ?? '' };
  const simple = SIMPLE.find((name) => name === page);
  return simple ? { kind: simple } : HOME;
}
