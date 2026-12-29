/** Small checks the browser and the server share (FE-6). Pure: no DOM, no Node APIs. */
import type { FieldError } from './errors';

const UUID_V4_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** RFC 9562 version 4 UUID: version nibble `4`, variant bits `10xx` (DATA-6). */
export const isUuidV4 = (value: string): boolean => UUID_V4_PATTERN.test(value);

/** A text's length in characters, an emoji counting as one. */
export const lengthOf = (value: string): number => [...value].length;

/** The form names are compared in: NFC, lowercase, so "Ana" and "ANA" are the same name. */
export const nameKey = (name: string): string => name.trim().normalize('NFC').toLowerCase();

/** Gives out names for data from an older version: at most `max` characters, and each one only once, whatever its capitals. */
export function uniqueNames(max: number) {
  const taken = new Set<string>();
  return (wanted: string): string => {
    const clean = wanted.replace(/\p{Cc}+/gu, ' ').trim();
    let name = clean;
    for (let count = 1; ; count += 1) {
      const ending = count === 1 ? '' : ` (${count})`;
      name = `${[...clean].slice(0, max - ending.length).join('').trim()}${ending}`;
      if (!taken.has(nameKey(name))) break;
    }
    taken.add(nameKey(name));
    return name;
  };
}

/** The errors among several checks. */
export const errorsOf = <Code extends string>(...errors: (FieldError<Code> | null)[]): FieldError<Code>[] =>
  errors.filter((error): error is FieldError<Code> => error !== null);
