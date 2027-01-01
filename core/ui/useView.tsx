import { useEffect, useMemo, useRef, useState } from 'react';
import { isHeld } from '../lib/leaving';
import { clearNotices } from '../lib/notices';

interface ViewOptions<View> {
  /** The view that a query string names (FE-4). */
  fromSearch: (search: string) => View;
  /** The address of a view, such as `?page=login`, or `/`. */
  toHref: (view: View) => string;
  /** The reader leaves the view, before the next one shows: closes what belongs to it, such as an open dialog. */
  onLeave?: () => void;
  /**
   * Asked before another page shows, by a link, Back or Forward. `true` keeps the reader where they are, such as while
   * the app asks whether to give up what they are doing; `leave` then goes on.
   */
  hold?: (leave: () => void) => boolean;
}

export interface ViewNavigation<View> {
  /** Opens a view in place, as a link does: a new entry in the browser's history, at the top of the page. */
  open: (view: View) => void;
  /** Changes the view and its address without a new entry: the page shown stays the same one. */
  replace: (view: View) => void;
  /** Whether `visit` is still the page shown, for work that ends after the reader may have left. */
  isCurrent: (visit: number) => boolean;
}

/** The address of the view shown, without the fragment. */
const currentAddress = () => window.location.pathname + window.location.search;

/**
 * The view that the address names, and going to another one (no router, STACK-2). Back and Forward follow the address.
 * `visit` is new for every page the reader opens: as a `key`, it gives a form that opens twice a fresh start. The page's
 * messages go with it, so one for the next page is shown after `open()`.
 */
export function useView<View>(options: ViewOptions<View>) {
  const [shown, setShown] = useState(() => ({ view: options.fromSearch(window.location.search), visit: 0 }));
  const latest = useRef(options);
  latest.current = options;
  const visit = useRef(0);
  const address = useRef(currentAddress());
  /** The reader has agreed to go back. */
  const leaving = useRef(false);

  const navigation = useMemo<ViewNavigation<View> & { follow: () => void }>(() => {
    /** The page shown first, for what is written on it, then the app. */
    const holds = (leave: () => void) => isHeld(leave) || (latest.current.hold?.(leave) ?? false);
    const enter = (view: View) => {
      clearNotices();
      latest.current.onLeave?.();
      visit.current += 1;
      setShown({ view, visit: visit.current });
    };
    const setAddress = (change: 'pushState' | 'replaceState', view: View) => {
      window.history[change](null, '', latest.current.toHref(view));
      address.current = currentAddress();
    };
    const open = (view: View) => {
      setAddress('pushState', view);
      enter(view);
      window.scrollTo(0, 0);
    };
    return {
      open: (view) => {
        if (!holds(() => open(view))) open(view);
      },
      replace: (view) => {
        setAddress('replaceState', view);
        setShown({ view, visit: visit.current });
      },
      isCurrent: (page) => visit.current === page,
      follow: () => {
        // A link within the page, such as a heading or a footnote, only changes the fragment: the page stays as it is.
        const same = address.current === currentAddress();
        if (!same && !leaving.current && holds(() => { leaving.current = true; window.history.back(); })) {
          window.history.pushState(null, '', address.current);
          return;
        }
        leaving.current = false;
        address.current = currentAddress();
        if (!same) enter(latest.current.fromSearch(window.location.search));
      },
    };
  }, []);

  useEffect(() => {
    window.addEventListener('popstate', navigation.follow);
    return () => window.removeEventListener('popstate', navigation.follow);
  }, [navigation]);

  return { ...shown, navigation: navigation as ViewNavigation<View> };
}
