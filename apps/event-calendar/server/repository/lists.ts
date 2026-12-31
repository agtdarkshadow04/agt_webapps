/** The SQL of what the Admin keeps in the dashboard: the national holidays and the change log. */
import { randomUUID } from 'node:crypto';
import { assertDataWrite } from '@agt/core/server/dataWrite';
import type { Db } from '@agt/core/server/sqlite';
import type { AdminChange, AdminHoliday } from '../../src/lib/events';
import type { ChangeContent, HolidayContent } from '../../src/lib/listInput';

/** One of the two lists: what the dashboard reads and writes of its table. */
export interface ContentList<Item extends { id: string; version: number }, Content> {
  all: (db: Db) => Item[];
  get: (db: Db, id: string) => Item | null;
  insert: (db: Db, content: Content) => Item;
  /** False if the row is gone or has another version by now. */
  update: (db: Db, id: string, version: number, content: Content) => boolean;
  remove: (db: Db, id: string, version: number) => boolean;
}

function contentList<Item extends { id: string; version: number; published: boolean }, Content extends { published: boolean }>(
  table: string, columns: readonly (keyof Content & string)[], order: string,
): ContentList<Item, Content> {
  const select = `SELECT id, ${columns.join(', ')}, version FROM ${table}`;
  const itemOf = (row: unknown) => ({ ...(row as Omit<Item, 'published'> & { published: number }), published: (row as { published: number }).published === 1 }) as Item;
  const valuesOf = (content: Content) => ({ ...(content as object), published: content.published ? 1 : 0, now: new Date().toISOString() });
  const get = (db: Db, id: string) => {
    const row = db.prepare(`${select} WHERE id = ?`).get(id);
    return row === undefined ? null : itemOf(row);
  };
  return {
    all: (db) => db.prepare(`${select} ORDER BY ${order}`).all().map(itemOf),
    get,
    insert: (db, content) => {
      assertDataWrite(`insert into ${table}`);
      const id = randomUUID();
      db.prepare(`INSERT INTO ${table} (id, ${columns.join(', ')}, created_at, updated_at) VALUES (@id, ${columns.map((column) => `@${column}`).join(', ')}, @now, @now)`)
        .run({ ...valuesOf(content), id });
      return get(db, id)!;
    },
    update: (db, id, version, content) => {
      assertDataWrite(`update ${table}`);
      return db.prepare(`UPDATE ${table} SET ${columns.map((column) => `${column} = @${column}`).join(', ')}, version = version + 1, updated_at = @now
        WHERE id = @id AND version = @version`).run({ ...valuesOf(content), id, version }).changes > 0;
    },
    remove: (db, id, version) => {
      assertDataWrite(`delete from ${table}`);
      return db.prepare(`DELETE FROM ${table} WHERE id = ? AND version = ?`).run(id, version).changes > 0;
    },
  };
}

/** Through the year, as the calendar lists them. */
export const HOLIDAYS = contentList<AdminHoliday, HolidayContent>('national_holidays', ['name', 'civilization', 'date', 'type', 'published'], 'substr(date, 6), name, id');
/** The newest first. */
export const CHANGES = contentList<AdminChange, ChangeContent>('changelog', ['date', 'changes', 'published'], 'date DESC, created_at DESC, id');
