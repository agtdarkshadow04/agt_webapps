/** The app's test server, members and logs. */
import { readFileSync } from 'node:fs';
import { parseCsv } from '@agt/core/lib/csv';
import { asOperationOwner } from '@agt/core/server/dataWrite';
import type { MemberInput, TestServer as CoreTestServer, TestServerOptions } from '@agt/core/testing/server';
import * as testing from '@agt/core/testing/server';
import { APP } from '../app';
import type { AppContext } from '../context';
import { fromSheetDate } from '../../src/lib/processedLogsCsv';
import { insertLog } from '../repository';
import type { NewLog } from '../repository';

export { CSRF, PNG, memberCookie, multipart, setupAdmin } from '@agt/core/testing/server';

export type TestServer = CoreTestServer<AppContext>;

export const createTestServer = (options: TestServerOptions<AppContext> = {}): Promise<TestServer> =>
  testing.createTestServer(APP, { ...options, own: { iamApiKey: null, discordWebhooks: { announce: null }, ...options.own } });

/** Creates a local member: a Traveller, unless overridden. */
export const createMember = (server: TestServer, overrides: Partial<MemberInput> = {}) =>
  testing.createMember(server, { username: 'traveller1', displayName: 'Traveller One', role: 'Traveller', ...overrides });

/** A published log as the archive has them, unless overridden. */
export function sampleLog(overrides: Partial<NewLog> = {}): NewLog {
  return {
    title: 'HTF Alba Research Academy',
    body: 'HTF Exploration Division IGravemind establishes the HTF Alba Research Academy.',
    startDate: '2026-06-20',
    endDate: '2026-06-24',
    significance: 'Low',
    eventType: 'Base',
    galaxy: 'Hyades',
    region: 'Oimudumu',
    system: 'AGT Momusthandi HTF',
    planet: 'Isma O29',
    coordinates: '0245:007F:0BBA:040A',
    planetIndex: null,
    reportingTraveller: 'IGravemind',
    mentionedTravellers: 'IGravemind',
    mentionedCivilizations: 'Hyades Travellers Foundation',
    links: ['https://nomanssky.fandom.com/wiki/HTF_Alba_Research_Academy'],
    images: [{ url: 'https://static.wikia.nocookie.net/nomanssky_gamepedia/images/6/6c/20260624113756_1.jpg', caption: 'HTF Alba Research Academy', credit: 'IGravemind' }],
    status: 'published',
    sortKey: null,
    submittedAt: '2026-06-24T10:00:00.000Z',
    publishedAt: '2026-06-24T12:00:00.000Z',
    ...overrides,
  };
}

/** Stores a log directly. */
export function seedLog(server: TestServer, overrides: Partial<NewLog> = {}): string {
  return asOperationOwner(() => insertLog(server.context.db, sampleLog(overrides)));
}

/** The sheet's published CSV, which the app's CSV must reproduce byte for byte. */
export const GOLDEN_CSV = readFileSync('tests/fixtures/sheet/ProcessedLogs.csv');

/**
 * The 16 logs of the golden file as stored logs, read by column position, numbered in file order. Values stay verbatim,
 * leading spaces included, as an import keeps them.
 */
export function goldenLogs(): NewLog[] {
  return parseCsv(GOLDEN_CSV.toString('utf8')).slice(2).map((cells, index) => {
    const date = (value: string) => (value === '' ? '' : fromSheetDate(value) ?? '');
    return sampleLog({
      startDate: date(cells[2]), significance: cells[3], region: cells[4], system: cells[5], planet: cells[6],
      body: cells[7], mentionedTravellers: cells[8], endDate: date(cells[9]), title: cells[10], galaxy: cells[11],
      eventType: cells[12], reportingTraveller: cells[13], coordinates: cells[14],
      links: [cells[17], cells[18], cells[19], cells[20], cells[21]],
      images: [
        { url: cells[15], caption: cells[22], credit: cells[24] },
        { url: cells[16], caption: cells[23], credit: cells[25] },
        { url: cells[27], caption: cells[28], credit: cells[29] },
      ],
      mentionedCivilizations: cells[26],
      sortKey: index + 1,
    });
  });
}
