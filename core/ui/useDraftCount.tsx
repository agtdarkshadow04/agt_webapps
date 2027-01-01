import { useEffect, useState } from 'react';
import { listDrafts } from '../lib/drafts';

/** How many drafts the member has, for the header; 0 until it is known. Counted again for each `visit`, and with `recount`. */
export function useDraftCount(memberId: string | null, visit: number): { count: number; recount: () => void } {
  const [count, setCount] = useState(0);
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (memberId === null) { setCount(0); return undefined; }
    const controller = new AbortController();
    // The header does without the number when it cannot be had.
    listDrafts(null, controller.signal).then((drafts) => setCount(drafts.length)).catch(() => undefined);
    return () => controller.abort();
  }, [memberId, visit, turn]);
  return { count, recount: () => setTurn((now) => now + 1) };
}
