/** What a national holiday and an entry of the change log may say. The dashboard checks it first, and the server decides. */
import { isIsoDate } from '@agt/core/lib/datetime';
import { coreFieldError } from '@agt/core/lib/errors';
import type { FieldError } from '@agt/core/lib/errors';
import { errorsOf, lengthOf } from '@agt/core/lib/validation';

/** The longest texts, in characters. */
export const LIST_LIMITS = { name: 200, civilization: 200, type: 200, changes: 10_000 } as const;

export interface HolidayContent { name: string; civilization: string; date: string; type: string; published: boolean }
export interface ChangeContent { date: string; changes: string; published: boolean }

const LABELS = { name: 'The name', civilization: 'The host', type: 'The type', date: 'The date', changes: 'The changes' } as const;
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

/** One entry has several changes: a comma or a new line starts the next. */
export const splitChanges = (changes: string): string[] => changes.split(/[,\n]/).map((change) => change.trim()).filter(Boolean);

export function checkChange(raw: ChangeContent): { content: ChangeContent; errors: FieldError[] } {
  const content = { date: raw.date.trim(), changes: raw.changes.replace(/\r\n?/g, '\n').trim(), published: raw.published };
  return {
    content,
    errors: errorsOf<string>(
      required('date', content.date), realDate(content.date),
      splitChanges(content.changes).length === 0 ? required('changes', '') : atMost('changes', content.changes),
    ),
  };
}
