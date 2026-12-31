import { randomUUID } from 'node:crypto';
import path from 'node:path';
import Database from 'better-sqlite3';

/** Events, holidays and changes for the browser tests, written straight into the server's database, as the old app's events come in. */

const base = {
  name: '', legacyId: null as string | null, status: 'published', type: 'Race', civilization: null as string | null, start: '', end: null as string | null,
  description: '', links: [] as string[], galaxy: 'Euclid', region: 'Sea of Gidzenuf', system: 'New Athena', planet: null as string | null, portalCode: '0123456789AB',
};

export interface Seed {
  /** Has everything an event can have but a cover. */
  rally: string;
  /** Only what it must have, and a portal code that is no address. */
  meet: string;
  pending: string;
}

export function seedEvents(): Seed {
  const db = new Database(path.join(process.env.AGT_E2E_DIR ?? '', 'data', 'agt-event-calendar.sqlite'));
  try {
    db.pragma('busy_timeout = 5000');
    const insert = (overrides: Partial<typeof base>) => {
      const event = { ...base, ...overrides, id: randomUUID(), now: new Date().toISOString() };
      db.prepare(`INSERT INTO events (id, legacy_id, status, name, type, civilization, start_utc, end_utc, description, links, galaxy, region, system, planet, portal_code, created_at, updated_at)
        VALUES (@id, @legacyId, @status, @name, @type, @civilization, @start, @end, @description, @links, @galaxy, @region, @system, @planet, @portalCode, @now, @now)`)
        .run({ ...event, links: JSON.stringify(event.links) });
      return event.id;
    };
    return db.transaction(() => {
      // After a failed test, the rest run in a new process, which seeds again.
      for (const table of ['events', 'national_holidays', 'changelog']) db.prepare(`DELETE FROM ${table}`).run();
      const now = new Date().toISOString();
      const holiday = db.prepare(`INSERT INTO national_holidays (id, name, civilization, date, type, published, created_at, updated_at) VALUES (?, ?, ?, ?, 'Anniversary', 1, ?, ?)`);
      holiday.run(randomUUID(), 'Founding Day', 'AGT', '2018-11-05', now, now);
      holiday.run(randomUUID(), 'Launch Day', 'Galactic Hub', '2021-02-28', now, now);
      db.prepare('INSERT INTO changelog (id, date, changes, published, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?)').run(randomUUID(), '2026-03-04', 'New filters, Fixed links', now, now);
      return {
        rally: insert({
          name: 'Euclid Rally', legacyId: 'C3D4', civilization: 'Galactic Hub', start: '2031-09-10T10:00:00.000Z', end: '2031-09-12T18:00:00.000Z',
          description: '## What to bring\n\nA **fast** ship. <script>alert(1)</script>\n\n## Rules\n\nBe kind.', planet: 'Nexus Point',
          links: ['https://example.org/rally', 'javascript:alert(1)'],
        }),
        meet: insert({ name: 'Hyades Trade Meet', type: 'Trade', galaxy: 'Hyades', start: '2031-09-20T23:30:00.000Z', portalCode: 'To be announced' }),
        pending: insert({ name: 'Not yet', status: 'pending', start: '2031-09-15T10:00:00.000Z' }),
      };
    })();
  } finally {
    db.close();
  }
}
