/**
 * The pages and their addresses: `/` with the categories and their search (`?q=`), `?category=<short name>`, and `?page=` with
 * `login` or `images`.
 */
export type View =
  | { kind: 'home'; q: string }
  | { kind: 'category'; shortName: string }
  | { kind: 'login' }
  | { kind: 'images' };

export const HOME: View = { kind: 'home', q: '' };

export const categoryHref = (shortName: string): string => `?category=${encodeURIComponent(shortName)}`;

export function viewHref(view: View): string {
  switch (view.kind) {
    case 'home': return view.q ? `/?${new URLSearchParams({ q: view.q })}` : '/';
    case 'category': return categoryHref(view.shortName);
    default: return `?page=${view.kind}`;
  }
}

/** The page of an address; an unknown one is the list of categories. */
export function viewFromSearch(search: string): View {
  const params = new URLSearchParams(search);
  const category = params.get('category');
  if (category) return { kind: 'category', shortName: category };
  const page = params.get('page');
  if (page === 'login' || page === 'images') return { kind: page };
  return { kind: 'home', q: params.get('q') ?? '' };
}
