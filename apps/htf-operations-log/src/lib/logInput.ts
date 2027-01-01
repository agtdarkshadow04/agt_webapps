/** What a log may say. The form checks it first, and the server decides. */
import { isIsoDate } from '@agt/core/lib/datetime';
import { coreFieldError, fieldErrorText } from '@agt/core/lib/errors';
import type { ErrorParams, FieldError } from '@agt/core/lib/errors';
import { parseUploadUrl } from '@agt/core/lib/uploads';
import { safeHttpUrl } from '@agt/core/lib/urls';
import { errorsOf, lengthOf } from '@agt/core/lib/validation';
import { DEFAULT_GALAXY, MAX_PLANET_INDEX, canonicalGalaxy, isEventType, isGalacticCoordinates, isSignificance, splitNames } from './logFields';
import type { LogContent } from './logs';

/** The longest texts, in characters, and the most links and images. The text's length is the limit of the HTF's former form. */
export const LOG_LIMITS = { title: 200, body: 1500, place: 200, traveller: 100, names: 1000, link: 2000, links: 5, images: 3, caption: 200 } as const;

/** How many words a good title has. Another length is only worth a notice. */
export const TITLE_WORDS = { min: 4, max: 6 } as const;

export type LogFieldCode = 'starts_with_equals' | 'end_before_start' | 'unchanged' | 'word_count' | 'duplicate_title' | 'duplicate_date_system';

/** The English texts of the app's own codes, as the server sends them. */
const TEXTS: Record<`field.${LogFieldCode}`, string> = {
  'field.starts_with_equals': '{{field}} cannot start with “=”.',
  'field.end_before_start': '{{field}} cannot be before the start date.',
  'field.unchanged': '{{field}} changes nothing.',
  'field.word_count': '{{field}} should have {{min}}–{{max}} words; it has {{count}}.',
  'field.duplicate_title': '{{field}} is the same as another log’s, “{{title}}”.',
  'field.duplicate_date_system': '{{field}} and the system are the same as another log’s, “{{title}}”.',
};

const LABELS: Record<string, string> = {
  title: 'The title', body: 'The text', startDate: 'The start date', endDate: 'The end date', significance: 'The significance',
  eventType: 'The event type', galaxy: 'The galaxy', region: 'The region', system: 'The system', planet: 'The planet',
  coordinates: 'The coordinates', planetIndex: 'The planet index', reportingTraveller: 'The reporting traveller',
  mentionedTravellers: 'The mentioned travellers', mentionedCivilizations: 'The mentioned civilizations', links: 'The link',
  images: 'The image', proposal: 'The proposed change',
};
const labelOf = (field: string) => LABELS[field.split('.')[0]] ?? field;

export const logFieldError = (field: string, code: LogFieldCode, params?: ErrorParams): FieldError => ({
  field, code, message: fieldErrorText({ code, message: '', params }, labelOf(field), TEXTS), ...(params ? { params } : {}),
});

/** An empty log of today, as the form starts. */
export const emptyLog = (today: string): LogContent => ({
  title: '', body: '', startDate: today, endDate: '', significance: '', eventType: '', galaxy: DEFAULT_GALAXY, region: '', system: '', planet: '',
  coordinates: '', planetIndex: null, reportingTraveller: '', mentionedTravellers: '', mentionedCivilizations: '', links: [], images: [],
});

/** A log's content trimmed, with its names separated alike and without empty links and images. */
export function tidyLog(log: LogContent): LogContent {
  const text = (value: string) => value.trim();
  const names = (value: string) => splitNames(value).join(', ');
  const galaxy = text(log.galaxy) || DEFAULT_GALAXY;
  return {
    title: text(log.title), body: text(log.body.replace(/\r\n?/g, '\n')), startDate: text(log.startDate), endDate: text(log.endDate),
    significance: log.significance, eventType: log.eventType, galaxy: canonicalGalaxy(galaxy) ?? galaxy,
    region: text(log.region), system: text(log.system), planet: text(log.planet), coordinates: text(log.coordinates).toUpperCase(), planetIndex: log.planetIndex,
    reportingTraveller: text(log.reportingTraveller), mentionedTravellers: names(log.mentionedTravellers), mentionedCivilizations: names(log.mentionedCivilizations),
    links: log.links.map(text).filter(Boolean),
    images: log.images.map(({ url, caption, credit }) => ({ url: text(url), caption: text(caption), credit: text(credit) }))
      .filter(({ url, caption, credit }) => url || caption || credit),
  };
}

/**
 * The log as it is stored, and what is wrong with it. A draft may still lack its title, text, significance, event type
 * and reporting traveller. No title, name or caption starts with `=`: a spreadsheet would run it as a formula.
 */
export function checkLog(raw: LogContent, { draft = false } = {}): { log: LogContent; errors: FieldError[] } {
  const log = tidyLog(raw);
  const required = (field: string, value: string) => (value ? null : coreFieldError(field, 'required', labelOf(field)));
  const complete = (field: string, value: string) => (draft ? null : required(field, value));
  const atMost = (field: string, value: string, max: number) => (lengthOf(value) > max ? coreFieldError(field, 'too_long', labelOf(field), { max }) : null);
  const noFormula = (field: string, value: string) => (value.startsWith('=') ? logFieldError(field, 'starts_with_equals') : null);
  const check = (field: string, wrong: boolean, code: 'not_allowed' | 'invalid_format' | 'invalid_url' | 'out_of_range') =>
    (wrong ? coreFieldError(field, code, labelOf(field)) : null);
  const tooMany = (field: string, count: number, max: number) => (count > max ? coreFieldError(field, 'too_many', labelOf(field), { max }) : null);
  const { startDate, endDate, planetIndex } = log;
  const datesKnown = isIsoDate(startDate) && isIsoDate(endDate);
  const errors = errorsOf<string>(
    complete('title', log.title), atMost('title', log.title, LOG_LIMITS.title), noFormula('title', log.title),
    complete('body', log.body), atMost('body', log.body, LOG_LIMITS.body),
    required('startDate', startDate), check('startDate', startDate !== '' && !isIsoDate(startDate), 'invalid_format'),
    check('endDate', endDate !== '' && !isIsoDate(endDate), 'invalid_format'),
    datesKnown && endDate < startDate ? logFieldError('endDate', 'end_before_start') : null,
    complete('significance', log.significance), check('significance', log.significance !== '' && !isSignificance(log.significance), 'not_allowed'),
    complete('eventType', log.eventType), check('eventType', log.eventType !== '' && !isEventType(log.eventType), 'not_allowed'),
    check('galaxy', canonicalGalaxy(log.galaxy) === null, 'not_allowed'),
    ...(['region', 'system', 'planet'] as const).map((field) => atMost(field, log[field], LOG_LIMITS.place)),
    check('coordinates', log.coordinates !== '' && !isGalacticCoordinates(log.coordinates), 'invalid_format'),
    check('planetIndex', planetIndex !== null && !(Number.isInteger(planetIndex) && planetIndex >= 0 && planetIndex <= MAX_PLANET_INDEX), 'out_of_range'),
    complete('reportingTraveller', log.reportingTraveller), atMost('reportingTraveller', log.reportingTraveller, LOG_LIMITS.traveller),
    ...(['mentionedTravellers', 'mentionedCivilizations'] as const).map((field) => atMost(field, log[field], LOG_LIMITS.names)),
    ...(['reportingTraveller', 'mentionedTravellers', 'mentionedCivilizations'] as const).map((field) => noFormula(field, log[field])),
    tooMany('links', log.links.length, LOG_LIMITS.links),
    ...log.links.flatMap((link, index) => [
      atMost(`links.${index}`, link, LOG_LIMITS.link), check(`links.${index}`, !safeHttpUrl(link), 'invalid_url'),
    ]),
    tooMany('images', log.images.length, LOG_LIMITS.images),
    ...log.images.flatMap(({ url, caption, credit }, index) => [
      required(`images.${index}.url`, url), atMost(`images.${index}.url`, url, LOG_LIMITS.link),
      check(`images.${index}.url`, url !== '' && !safeHttpUrl(url) && !parseUploadUrl(url), 'invalid_url'),
      atMost(`images.${index}.caption`, caption, LOG_LIMITS.caption), noFormula(`images.${index}.caption`, caption),
      atMost(`images.${index}.credit`, credit, LOG_LIMITS.caption), noFormula(`images.${index}.credit`, credit),
    ]),
  );
  return { log, errors };
}

/** A notice when the title is unusually short or long. It stops nothing. */
export function titleNotice(title: string): FieldError | null {
  const count = title.split(/\s+/).filter(Boolean).length;
  return count > 0 && (count < TITLE_WORDS.min || count > TITLE_WORDS.max) ? logFieldError('title', 'word_count', { ...TITLE_WORDS, count }) : null;
}

/** The fields that two versions of a log differ in. */
export const changedLogFields = (before: LogContent, after: LogContent): (keyof LogContent)[] =>
  (Object.keys(emptyLog('')) as (keyof LogContent)[]).filter((field) => JSON.stringify(before[field]) !== JSON.stringify(after[field]));
