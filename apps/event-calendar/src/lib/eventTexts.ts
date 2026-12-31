import { fieldErrorText } from '@agt/core/lib/errors';
import type { FieldError } from '@agt/core/lib/errors';
import type { Translations } from '../translations';

const LABELS: Record<string, keyof Translations> = {
  name: 'eventName', type: 'eventType', civilization: 'host', start: 'startDateTime', end: 'endDateTime', galaxy: 'galaxy', region: 'region', system: 'system',
  planet: 'planet', portalCode: 'portalCode', description: 'description', links: 'relatedLinks', coverImageId: 'coverImage', cover: 'coverImage', agtUsername: 'agtUsername',
};

/** What a field of an event is called; one link with its number. */
export function eventLabel(t: Translations, field: string): string {
  const [name, index] = field.split('.');
  const label = LABELS[name];
  return (label ? t[label] : name) + (index === undefined ? '' : ` (${Number(index) + 1})`);
}

export const eventErrorText = (t: Translations, error: FieldError): string => fieldErrorText(error, eventLabel(t, error.field), t);
