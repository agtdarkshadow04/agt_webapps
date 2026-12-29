/** Reads what `pg_restore --data-only` prints: a `COPY` statement for each table, with its rows as text. */

export type Row = Record<string, string | null>;

const ESCAPES: Record<string, string> = { b: '\b', f: '\f', n: '\n', r: '\r', t: '\t', v: '\v' };
const valueOf = (field: string): string | null => (field === '\\N' ? null : field.replace(/\\(.)/gs, (_, character: string) => ESCAPES[character] ?? character));

/** The rows of every table by its name. */
export function readDump(sql: string): Map<string, Row[]> {
  const tables = new Map<string, Row[]>();
  let columns: string[] | null = null;
  let rows: Row[] = [];
  // Only a line feed ends a line: a carriage return inside a value is escaped.
  for (const line of sql.split('\n')) {
    if (columns === null) {
      const copy = /^COPY public\.(\w+) \((.*)\) FROM stdin;$/.exec(line);
      if (!copy) continue;
      columns = copy[2].split(', ').map((name) => name.replaceAll('"', ''));
      rows = [];
      tables.set(copy[1], rows);
    } else if (line === '\\.') {
      columns = null;
    } else {
      const fields = line.split('\t');
      if (fields.length !== columns.length) throw new Error('The dump has a row with the wrong number of values.');
      rows.push(Object.fromEntries(columns.map((name, index) => [name, valueOf(fields[index])])));
    }
  }
  if (columns !== null) throw new Error('The dump ends in the middle of a table.');
  return tables;
}

/** `{a,b}`, as PostgreSQL prints an array of IDs. */
export const idsOf = (array: string | null): string[] => (array ?? '{}').slice(1, -1).split(',').filter(Boolean);

/** A PostgreSQL time with its zone, as the suite stores times. */
export function timeOf(value: string | null): string {
  const time = new Date((value ?? '').replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00'));
  if (Number.isNaN(time.getTime())) throw new Error(`The dump has a time that cannot be read: ${value}`);
  return time.toISOString();
}
