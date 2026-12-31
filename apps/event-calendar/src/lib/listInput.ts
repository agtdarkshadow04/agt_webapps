/** What a national holiday may say. The dashboard checks it first, and the server decides. */
import { isIsoDate } from '@agt/core/lib/datetime';
import { coreFieldError } from '@agt/core/lib/errors';
import type { FieldError } from '@agt/core/lib/errors';
import { errorsOf, lengthOf } from '@agt/core/lib/validation';

/** The longest texts, in characters. */
export const LIST_LIMITS = { name: 200, civilization: 200, type: 200 } as const;

export interface HolidayContent { name: string; civilization: string; date: string; type: string; published: boolean }

const LABELS = { name: 'The name', civilization: 'The host', type: 'The type', date: 'The date' } as const;
const required = (field: keyof typeof LABELS, value: string) => (value ? null : coreFieldError(field, 'required', LABELS[field]));
const atMost = (field: keyof typeof LIST_LIMITS, value: string) =>
  (lengthOf(value) > LIST_LIMITS[field] ? coreFieldError(field, 'too_long', LABELS[field], { max: LIST_LIMITS[field] }) : null);
const realDate = (date: string) => (date && !isIsoDate(date) ? coreFieldError('date', 'invalid_format', LABELS.date) : null);

/** The holiday as it is stored, and what is wrong with it. */
export function checkHoliday(raw: HolidayContent): { content: HolidayContent; errors: FieldError[] } {
  const content = { name: raw.name.trim(), civilization: raw.civilization.trim(), date: raw.date.trim(), type: raw.type.trim(), published: raw.published };
  const texts = ['name', 'civilization', 'type'] as const;
  return {
    content,
    errors: errorsOf<string>(
      ...([...texts, 'date'] as const).map((field) => required(field, content[field])), ...texts.map((field) => atMost(field, content[field])), realDate(content.date),
    ),
  };
}
