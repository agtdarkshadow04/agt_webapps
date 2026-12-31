/** An event while it is written: every field as its control has it, times at the reader's UTC offset. */
import { localInputToUtcIso, utcIsoToLocalInput } from '@agt/core/lib/datetime';
import type { EventContent } from './events';

export interface EventForm {
  name: string; type: string; civilization: string;
  start: string; end: string;
  galaxy: string; region: string; system: string; planet: string; portalCode: string;
  description: string;
  /** One to a line. */
  links: string;
}

export const EMPTY_FORM: EventForm = {
  name: '', type: '', civilization: '', start: '', end: '', galaxy: 'Euclid', region: '', system: '', planet: '', portalCode: '', description: '', links: '',
};

export const formOf = (event: EventContent, offsetMinutes: number): EventForm => ({
  name: event.name, type: event.type, civilization: event.civilization ?? '',
  start: utcIsoToLocalInput(event.start, offsetMinutes), end: utcIsoToLocalInput(event.end, offsetMinutes),
  galaxy: event.galaxy, region: event.region, system: event.system, planet: event.planet ?? '', portalCode: event.portalCode,
  description: event.description, links: event.links.join('\n'),
});

/** The time of a control in UTC. One that is not complete stays as it is, for the check to find. */
const utcOf = (value: string, offsetMinutes: number) => localInputToUtcIso(value, offsetMinutes) ?? value;

export const contentOf = (form: EventForm, coverImageId: string | null, offsetMinutes: number): EventContent => ({
  ...form, start: utcOf(form.start, offsetMinutes), end: utcOf(form.end, offsetMinutes) || null, links: form.links.split('\n'), coverImageId,
});

/** The same times once the reader has chosen another UTC offset. */
export function moveForm(form: EventForm, from: number, to: number): EventForm {
  const moved = (value: string) => utcIsoToLocalInput(localInputToUtcIso(value, from), to);
  return { ...form, start: moved(form.start), end: moved(form.end) };
}
