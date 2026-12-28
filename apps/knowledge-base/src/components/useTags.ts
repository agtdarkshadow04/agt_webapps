import { useCallback, useEffect, useState } from 'react';
import type { MemberSession } from '@agt/core/lib/members';
import { listTags } from '../lib/tagApi';
import type { Tag } from '../lib/tags';

/** Every tag, or null until they are loaded, also while the reader has to sign in first. */
export function useTags(member: MemberSession | null | undefined) {
  const [tags, setTags] = useState<Tag[] | null>(null);
  const reloadTags = useCallback(() => listTags().then(setTags), []);
  const reader = member === undefined ? undefined : member?.id ?? null;
  // The page works without them, and says itself why it can't show any articles.
  useEffect(() => { if (reader !== undefined) reloadTags().catch(() => undefined); }, [reader]);
  return { tags, reloadTags };
}
