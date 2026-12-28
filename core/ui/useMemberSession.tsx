import { useEffect, useState } from 'react';
import { getMemberSession } from '../lib/memberApi';
import type { MemberSession } from '../lib/members';

/** Who is signed in (MEM-8): undefined until the server has answered, null for a visitor. */
export function useMemberSession() {
  const [member, setMember] = useState<MemberSession | null | undefined>(undefined);
  useEffect(() => {
    const controller = new AbortController();
    getMemberSession(controller.signal).then(setMember).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      console.error('Unable to load the member session', error);
      setMember(null);
    });
    return () => controller.abort();
  }, []);
  return [member, setMember] as const;
}
