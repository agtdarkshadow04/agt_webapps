/** What a Reporter's proposed edit changes (#8, plan §4). Pure, no DOM. */
import { REVISION_FIELDS } from './articles';
import type { RevisionContent } from './articles';

/** The fields whose text differs between the published article and the proposed edit, in the form's order. */
export function changedFields(published: RevisionContent, proposed: RevisionContent): (keyof RevisionContent)[] {
  return REVISION_FIELDS.filter((field) => published[field] !== proposed[field]);
}
