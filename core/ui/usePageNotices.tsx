import { useEffect, useId, useMemo } from 'react';
import { clearNotices, showNotice } from '../lib/notices';
import type { NoticeKind } from '../lib/notices';

/**
 * Messages of one part of the page, in the notification bar: `show` replaces the part's last one, `clear` removes it.
 * They go with the part: once it is off the page, its message is cleared and a late one is not shown. Not for a
 * field's error, which stays at its field, nor for a dialog's or a short form's, which stay in it.
 */
export function usePageNotices(): { show: (kind: NoticeKind, text: string) => void; clear: () => void } {
  const source = useId();
  const part = useMemo(() => {
    let gone = false;
    return {
      notices: {
        show: (kind: NoticeKind, text: string) => { if (!gone) showNotice(source, kind, text); },
        clear: () => clearNotices(source),
      },
      enter: () => {
        gone = false;
        return () => { gone = true; clearNotices(source); };
      },
    };
  }, [source]);
  useEffect(part.enter, [part]);
  return part.notices;
}
