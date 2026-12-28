/** Tags: one list for all articles, which Moderators look after. Each has a colour of its own. */
import { isHexColor } from '@agt/core/lib/colors';
import { coreFieldError } from '@agt/core/lib/errors';
import type { FieldError } from '@agt/core/lib/errors';
import { errorsOf, lengthOf } from '@agt/core/lib/validation';

export interface TagInput {
  /** Unique, whatever its capitals. */
  name: string;
  /** `#rrggbb`. */
  color: string;
}

export interface Tag extends TagInput { id: string }

export const TAG_LIMITS = { name: 40, forEachArticle: 12 } as const;

export const tagErrors = ({ name, color }: TagInput): FieldError[] => errorsOf(
  !name.trim() ? coreFieldError('name', 'required', 'The name')
    : lengthOf(name.trim()) > TAG_LIMITS.name ? coreFieldError('name', 'too_long', 'The name', { max: TAG_LIMITS.name }) : null,
  isHexColor(color) ? null : coreFieldError('color', 'invalid_format', 'The color'),
);

/** The colour a new tag starts with: always the same one for a name, and always a light one. */
export function colorOfName(name: string): string {
  let hash = 0;
  for (let index = 0; index < name.length; index += 1) hash = name.charCodeAt(index) + ((hash << 5) - hash);
  return `#${[0, 8, 16].map((shift) => Math.floor((((hash >> shift) & 0xff) + 255) / 2).toString(16)).join('')}`;
}
