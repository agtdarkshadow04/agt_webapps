/** A log's fields in the reader's language. */
import { fieldErrorText } from '@agt/core/lib/errors';
import type { FieldError } from '@agt/core/lib/errors';
import { formatTranslation } from '@agt/core/lib/translations';
import type { Translations } from '../translations';
import { changedLogFields } from './logInput';
import type { LogContent } from './logs';

const LABELS = {
  title: 'fieldTitle', body: 'fieldBody', startDate: 'fieldStartDate', endDate: 'fieldEndDate', significance: 'significance', eventType: 'eventType',
  galaxy: 'galaxy', region: 'region', system: 'system', planet: 'fieldPlanet', coordinates: 'galacticCoordinates', planetIndex: 'fieldPlanetIndex',
  reportingTraveller: 'fieldReportingTraveller', mentionedTravellers: 'mentionedTravellers', mentionedCivilizations: 'mentionedCivilizations',
  links: 'links', images: 'fieldImages',
} as const satisfies Record<keyof LogContent, keyof Translations>;
const IMAGE_LABELS = { url: 'fieldImageUrl', caption: 'fieldCaption', credit: 'fieldCredit' } as const;

export const logLabel = (t: Translations, field: keyof LogContent): string => t[LABELS[field]];

/** The label of a field that the server names, such as `links.0` or `images.1.caption`. */
function labelOf(t: Translations, field: string): string {
  const [name, index, part] = field.split('.');
  if (name === 'proposal') return t.fieldRevision;
  if (name === 'images' && index) {
    return `${formatTranslation(t.fieldImage, { number: Number(index) + 1 })}: ${t[IMAGE_LABELS[part as keyof typeof IMAGE_LABELS] ?? 'fieldImageUrl']}`;
  }
  const label = name in LABELS ? logLabel(t, name as keyof LogContent) : name;
  return index ? `${label} (${Number(index) + 1})` : label;
}

export const logErrorText = (t: Translations, error: FieldError): string => fieldErrorText(error, labelOf(t, error.field), t);

/** What a proposed change changes, as text. */
export function proposedFields(t: Translations, before: LogContent, after: LogContent) {
  const text = (log: LogContent, field: keyof LogContent): string => {
    const value = log[field];
    if (field === 'images') return log.images.map((image) => [image.url, image.caption, image.credit].filter(Boolean).join('\n')).join('\n\n');
    if (field === 'links') return log.links.join('\n');
    if ((field === 'significance' || field === 'eventType') && value) return (t as Record<string, string>)[`${field}.${String(value)}`] ?? String(value);
    return String(value ?? '');
  };
  return changedLogFields(before, after).map((field) => ({ key: field, label: logLabel(t, field), before: text(before, field), after: text(after, field) }));
}
