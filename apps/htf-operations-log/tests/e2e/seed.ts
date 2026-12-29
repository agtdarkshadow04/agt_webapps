import { randomUUID } from 'node:crypto';
import path from 'node:path';
import Database from 'better-sqlite3';
import { E2E_PORT } from './fixtures';

/**
 * Published logs for the browser tests, written straight into the server's database: quicker than writing and publishing
 * each. SQLite lets this process write while the server runs, and the browser tests import no server code.
 */

const base = {
  title: '', body: 'A survey of the inter-stellar distances in Zehkovs.\n\nA total of 41 systems were mapped.', startDate: '2025-10-31', endDate: '',
  significance: 'Low', eventType: 'Lore', galaxy: 'Hyades', region: 'Zehkovs', system: '', planet: '', coordinates: '',
  mentionedTravellers: '', mentionedCivilizations: '', status: 'published',
  links: [] as string[], images: [] as { url: string; caption: string; credit: string }[],
};

export interface Seed {
  /** Has everything a log can have; its second image is missing. */
  full: string;
  /** Not published. */
  hidden: string;
}

export function seedLogs(): Seed {
  const db = new Database(path.join(process.env.AGT_E2E_DIR ?? '', 'data', 'agt-htf-operations-log.sqlite'));
  try {
    db.pragma('busy_timeout = 5000');
    const now = new Date().toISOString();
    const insert = (overrides: Partial<typeof base>) => {
      const { links, images, ...log } = { ...base, ...overrides };
      const id = randomUUID();
      db.prepare(`INSERT INTO logs (id, status, title, body, start_date, end_date, significance, event_type, galaxy, region, system, planet, coordinates,
          reporting_traveller, mentioned_travellers, mentioned_civilizations, published_at, created_at, updated_at)
        VALUES (@id, @status, @title, @body, @startDate, @endDate, @significance, @eventType, @galaxy, @region, @system, @planet, @coordinates,
          'AGTDarkShadow04', @mentionedTravellers, @mentionedCivilizations, @now, @now, @now)`).run({ ...log, id, now });
      links.forEach((url, index) => db.prepare('INSERT INTO log_links (log_id, position, url) VALUES (?, ?, ?)').run(id, index + 1, url));
      images.forEach(({ url, caption, credit }, index) => db.prepare('INSERT INTO log_images (log_id, position, url, caption, credit) VALUES (?, ?, ?, ?, ?)')
        .run(id, index + 1, url, caption, credit));
      const name = db.prepare('INSERT OR IGNORE INTO log_names (log_id, kind, name, normalized_name) VALUES (?, ?, ?, ?)');
      const named = (kind: string, names: string) =>
        names.split(', ').filter(Boolean).forEach((one) => name.run(id, kind, one, one.toLowerCase()));
      named('reporting_traveller', 'AGTDarkShadow04');
      named('mentioned_traveller', log.mentionedTravellers);
      named('civilization', log.mentionedCivilizations);
      db.prepare('INSERT INTO logs_fts (log_id, title, body, places, names) VALUES (?, ?, ?, ?, ?)')
        .run(id, log.title, log.body, `${log.region} ${log.system} ${log.planet}`, `AGTDarkShadow04 ${log.mentionedTravellers}`);
      return id;
    };
    return db.transaction(() => {
      const full = insert({
        title: 'HTF/ITF Embassy Exchange',
        body: 'Following diplomatic talks, the Foundations agreed to establish embassies.\n\nThey stand as testaments to *friendship*.',
        startDate: '2026-06-13', endDate: '2026-06-14', significance: 'Major', eventType: 'Embassy', galaxy: 'Isdoraijung', region: 'Umuiri Cloud',
        system: 'Isdoraijung Travellers Foundation Star', planet: 'ITF Capital', coordinates: '043D:0072:0D44:00FB',
        mentionedTravellers: 'AGTDarkShadow04, Fulgre', mentionedCivilizations: 'Hyades Travellers Foundation, Isdoraijung Travellers Foundation',
        links: ['https://nomanssky.fandom.com/wiki/HTF_Embassy_of_Isdoraijung_ITF', 'javascript:alert(1)'],
        images: [
          { url: `http://127.0.0.1:${E2E_PORT}/AgtOfficialLogo.webp`, caption: 'The embassy', credit: 'AGTDarkShadow04' },
          { url: `http://127.0.0.1:${E2E_PORT}/uploads/missing.png`, caption: 'Its garden', credit: 'Fulgre' },
        ],
      });
      const hidden = insert({ title: 'Not yet reviewed', status: 'submitted', startDate: '2030-01-01' });
      // Enough for a second page.
      for (let day = 1; day <= 25; day += 1) insert({ title: `Survey ${day}`, startDate: `2024-01-${String(day).padStart(2, '0')}` });
      return { full, hidden };
    })();
  } finally {
    db.close();
  }
}
