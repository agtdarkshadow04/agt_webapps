/** The pages and their addresses: `/`, `?log=<id>`, `?page=login` and `?page=images`. */
export type View =
  | { kind: 'home' }
  | { kind: 'log'; id: string }
  | { kind: 'login' }
  | { kind: 'images' };

export const logHref = (id: string): string => `?log=${encodeURIComponent(id)}`;

export function viewHref(view: View): string {
  switch (view.kind) {
    case 'home': return '/';
    case 'log': return logHref(view.id);
    default: return `?page=${view.kind}`;
  }
}

/** The page of an address; an unknown one is the list. */
export function viewFromSearch(search: string): View {
  const params = new URLSearchParams(search);
  const log = params.get('log');
  if (log) return { kind: 'log', id: log };
  const page = params.get('page');
  return page === 'login' || page === 'images' ? { kind: page } : { kind: 'home' };
}
