/** The pages and their addresses: `/`, `?note=<id>`, `?page=write` (with `&id=<id>` to edit), `?page=login` and `?page=images`. */
export type View =
  | { kind: 'home' }
  | { kind: 'note'; id: string }
  | { kind: 'write'; id: string | null }
  | { kind: 'login' }
  | { kind: 'images' };

export const noteHref = (id: string): string => `?note=${encodeURIComponent(id)}`;

export function viewHref(view: View): string {
  switch (view.kind) {
    case 'home': return '/';
    case 'note': return noteHref(view.id);
    case 'write': return view.id ? `?page=write&id=${encodeURIComponent(view.id)}` : '?page=write';
    default: return `?page=${view.kind}`;
  }
}

/** The page of an address; an unknown one is the list. */
export function viewFromSearch(search: string): View {
  const params = new URLSearchParams(search);
  const note = params.get('note');
  if (note) return { kind: 'note', id: note };
  const page = params.get('page');
  if (page === 'write') return { kind: 'write', id: params.get('id') || null };
  return page === 'login' || page === 'images' ? { kind: page } : { kind: 'home' };
}
