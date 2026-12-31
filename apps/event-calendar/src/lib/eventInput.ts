/** What an event may say. The form checks it first, and the server decides. */
import { coreFieldError, fieldErrorText } from '@agt/core/lib/errors';
import type { FieldError } from '@agt/core/lib/errors';
import { safeHttpUrl } from '@agt/core/lib/urls';
import { errorsOf, lengthOf } from '@agt/core/lib/validation';
import type { EventContent } from './events';

/** The longest texts, in characters, and the most links. */
export const EVENT_LIMITS = {
  name: 200, type: 100, civilization: 200, galaxy: 200, region: 200, system: 200, planet: 200, description: 100_000, link: 2000, links: 20, agtUsername: 64,
} as const;

const LABELS: Record<string, string> = {
  name: 'The name', type: 'The event type', civilization: 'The host', start: 'The start', end: 'The end', description: 'The description', links: 'The link',
  galaxy: 'The galaxy', region: 'The region', system: 'The system', planet: 'The planet', portalCode: 'The portal code', coverImageId: 'The cover image',
  agtUsername: 'The AGT username',
};
export const labelOf = (field: string): string => LABELS[field.split('.')[0]] ?? field;

const END_BEFORE_START = '{{field}} cannot be before the start.';

const UTC_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?Z$/;
/** A time as it is stored, or null for anything but a UTC one. */
function utcTime(value: string): string | null {
  const time = UTC_TIME.test(value) ? new Date(value) : null;
  if (!time || Number.isNaN(time.getTime())) return null;
  // February 30 would become March 2.
  return time.toISOString().startsWith(value.slice(0, 16)) ? time.toISOString() : null;
}

/** Shown as glyphs if it is an address, and as text if it is one of the codes that calendars before this one had. */
const PORTAL_CODE = /^[0-9A-Z]{12}$/;

const required = (field: string, value: string) => (value ? null : coreFieldError(field, 'required', labelOf(field)));
const atMost = (field: string, value: string | null, max: number) => (value && lengthOf(value) > max ? coreFieldError(field, 'too_long', labelOf(field), { max }) : null);

/** The event as it is stored, and what is wrong with it. */
export function checkEvent(raw: EventContent): { event: EventContent; errors: FieldError[] } {
  const optional = (value: string | null) => value?.trim() || null;
  const start = utcTime(raw.start.trim());
  const end = raw.end && utcTime(raw.end.trim());
  const description = raw.description.replace(/\r\n?/g, '\n');
  const event: EventContent = {
    name: raw.name.trim(), type: raw.type.trim(), civilization: optional(raw.civilization), start: start ?? raw.start.trim(), end: raw.end ? end ?? raw.end.trim() : null,
    // Markdown as it was written, unless there is nothing in it.
    description: description.trim() ? description : '',
    links: [...new Set(raw.links.map((link) => link.trim()).filter(Boolean))],
    galaxy: raw.galaxy.trim(), region: raw.region.trim(), system: raw.system.trim(), planet: optional(raw.planet), portalCode: raw.portalCode.trim().toUpperCase(),
    // The server's schema check turns a null into an empty text.
    coverImageId: optional(raw.coverImageId)?.toLowerCase() ?? null,
  };
  const invalid = (field: string, wrong: boolean, code: 'invalid_format' | 'invalid_url' = 'invalid_format') => (wrong ? coreFieldError(field, code, labelOf(field)) : null);
  const errors = errorsOf<string>(
    ...(['name', 'type', 'start', 'galaxy', 'region', 'system', 'portalCode'] as const).map((field) => required(field, event[field])),
    ...(['name', 'type', 'civilization', 'galaxy', 'region', 'system', 'planet', 'description'] as const).map((field) => atMost(field, event[field], EVENT_LIMITS[field])),
    invalid('start', event.start !== '' && !start), invalid('end', event.end !== null && !end),
    start && end && end < start
      ? { field: 'end', code: 'end_before_start', message: fieldErrorText({ code: 'end_before_start', message: '' }, labelOf('end'), { 'field.end_before_start': END_BEFORE_START }) } : null,
    invalid('portalCode', event.portalCode !== '' && !PORTAL_CODE.test(event.portalCode)),
    event.links.length > EVENT_LIMITS.links ? coreFieldError('links', 'too_many', labelOf('links'), { max: EVENT_LIMITS.links }) : null,
    ...event.links.flatMap((link, index) => [atMost(`links.${index}`, link, EVENT_LIMITS.link), invalid(`links.${index}`, !safeHttpUrl(link), 'invalid_url')]),
  );
  return { event, errors };
}

/** The AGT username that a visitor gives with an event. Nobody checks whether it is theirs. */
export function checkAgtUsername(raw: string): { username: string; errors: FieldError[] } {
  const username = raw.trim();
  return { username, errors: errorsOf(required('agtUsername', username), atMost('agtUsername', username, EVENT_LIMITS.agtUsername)) };
}

/** The fields that two versions of an event differ in. */
export const changedEventFields = (before: EventContent, after: EventContent): string[] =>
  (Object.keys(after) as (keyof EventContent)[]).filter((field) => JSON.stringify(before[field]) !== JSON.stringify(after[field]));
