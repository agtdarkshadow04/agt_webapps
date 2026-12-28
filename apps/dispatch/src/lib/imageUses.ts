import type { ImageUse } from '@agt/core/lib/imageApi';
import type { Translations } from '../translations';

/** What an image list says about a use: that it is a proposed edit, or the article's status. */
export function imageUseLabel({ targetType, status }: ImageUse, t: Translations): string {
  if (targetType === 'revision') return t.imageUseRevision;
  return status === 'deleted' ? t.statusDeleted : t[`status.${status}` as keyof Translations] ?? status;
}
