/**
 * The civilization list (#11, plan §5.3, spec §10.10): the Admin's Civilizations tab routes, the directory sync and
 * its job. The fetch and the parsing run outside the write lock (FET-5); applying the entries and recording the
 * status are data writes of their own (FET-4). A sync never changes what users see: new entries arrive unselected,
 * entries that left the directory are only marked, nothing is deleted and entries added by hand are never touched.
 */
import type { FastifyBaseLogger, FastifyInstance, FastifyRequest } from 'fastify';
import { readCivilizationDirectory } from '../src/lib/civilizations';
import { isUuidV4 } from '@agt/core/lib/validation';
import type { DirectoryEntry } from '../src/lib/civilizations';
import { setAudit } from '@agt/core/server/audit';
import type { AppContext } from './context';
import { setting } from './context';
import { HttpError } from '@agt/core/server/http';
import { ListFetcher } from './listFetch';
import type { FetchReason } from './listFetch';
import { route } from '@agt/core/server/route';
import type { RouteDefinition } from '@agt/core/server/route';
import * as repo from './repository';
import { NoContent } from '@agt/core/server/schemas';
import {
  AdminCivilizationListSchema, CivilizationChangeResultSchema, CivilizationSelectionBodySchema, CivilizationSyncResultSchema, IdParams,
} from './schemas';

declare module 'fastify' {
  interface FastifyRequest {
    /** The directory fetched and parsed in the sync route's `prepare` step, outside the write lock (FET-5). */
    civilizationDirectory?: DirectoryOutcome;
    /** This request holds the one sync that may run (FET-5). */
    holdsCivilizationSync?: boolean;
  }
}

/**
 * Deletes a civilization added by hand that no article names, for the Admin and Chief Editors alike (#11), and audits
 * it with its name. `404` for an unknown ID; `409 civilization_from_directory` for a directory entry, which is cleared
 * instead; `409 civilization_in_use` while an article, of any status, names it.
 */
export function deleteCivilization(context: AppContext, request: FastifyRequest, id: string): void {
  const result = isUuidV4(id) ? repo.deleteManualCivilization(context.db, id) : { outcome: 'not_found' as const };
  if (result.outcome === 'not_found') throw new HttpError(404, 'not_found', 'No such civilization.');
  setAudit(request, { targetType: 'civilization', targetId: id, details: { name: result.name } });
  if (result.outcome === 'from_directory') {
    throw new HttpError(409, 'civilization_from_directory', 'Only civilizations added by hand can be deleted; clear a directory entry instead.');
  }
  if (result.outcome === 'in_use') {
    throw new HttpError(409, 'civilization_in_use', 'An article names this civilization, so it cannot be deleted; clear it instead.');
  }
}

export type DirectoryOutcome = { ok: true; entries: DirectoryEntry[] } | { ok: false; reason: FetchReason };

export interface SyncResult {
  ok: boolean;
  error: FetchReason | null;
  entries: number;
  added: number;
  marked: number;
}

/** One sync of the list at a time, for the route and the job (FET-5). Per app, never module state (SRV-3). */
export interface SyncState {
  running: boolean;
  /**
   * Epoch milliseconds of the job's last fetch. `list_fetches` records an attempt only when its data write succeeds,
   * so without this a write refused during a long backup would fetch the directory again at every check.
   */
  lastJobAttempt?: number;
}

/** How often the job checks whether a sync is due; the interval itself is `civilizations.syncIntervalHours`. */
export const SYNC_CHECK_MS = 60_000;

/** The request and the parsing (FET-2, FET-3): outside any data write. */
export async function fetchDirectory(context: AppContext, fetchImpl?: typeof fetch): Promise<DirectoryOutcome> {
  const fetched = await new ListFetcher(context, 'civilizations', fetchImpl).fetchText();
  if (!fetched.ok) return fetched;
  const entries = readCivilizationDirectory(fetched.text);
  return entries ? { ok: true, entries } : { ok: false, reason: 'invalid_entries' };
}

/**
 * Applies a fetched directory and records the status (FET-4, FET-6); call it inside the data write. A failed fetch
 * changes no entry and records its reason. Logs one entry (source `fetch`), never the body.
 */
export function applyDirectory(context: AppContext, outcome: DirectoryOutcome, log: Pick<FastifyBaseLogger, 'info' | 'warn'>): SyncResult {
  if (!outcome.ok) {
    repo.recordListFetch(context.db, 'civilizations', { ok: false, error: outcome.reason });
    log.warn({ source: 'fetch', list: 'civilizations', reason: outcome.reason }, `The civilization list sync failed (${outcome.reason}).`);
    return { ok: false, error: outcome.reason, entries: 0, added: 0, marked: 0 };
  }
  const { added, marked } = repo.applyCivilizationDirectory(context.db, outcome.entries);
  repo.recordListFetch(context.db, 'civilizations', { ok: true, added, marked });
  log.info({ source: 'fetch', list: 'civilizations', entries: outcome.entries.length, added, marked },
    `The civilization list was synced: ${added} added, ${marked} no longer listed.`);
  return { ok: true, error: null, entries: outcome.entries.length, added, marked };
}

/**
 * Whether the job should sync now: on a schedule, fetching on, and the interval passed since the last attempt, the
 * recorded one or the job's own last fetch, whichever is later.
 */
export function syncDue(context: AppContext, now = Date.now(), state?: SyncState): boolean {
  const hours = setting(context, 'civilizations.syncIntervalHours');
  if (hours <= 0 || context.config.civilizations.sourceUrl === null) return false;
  const recorded = repo.listFetchStatus(context.db, 'civilizations').lastAttemptAt;
  const last = Math.max(recorded === null ? -Infinity : Date.parse(recorded), state?.lastJobAttempt ?? -Infinity);
  return now - last >= hours * 3_600_000;
}

/**
 * The scheduled sync (FET-5): a job through the lock's runner, so it never runs during a restore; the fetch outside the
 * write lock, then one data write. Off while `civilizations.syncIntervalHours` is 0, the default.
 */
export async function runScheduledSync(context: AppContext, state: SyncState, log: FastifyBaseLogger, fetchImpl?: typeof fetch): Promise<SyncResult | undefined> {
  if (state.running || !syncDue(context, Date.now(), state)) return undefined;
  state.running = true;
  try {
    return await context.operation.runJob({ name: 'civilizationSync', writesData: false }, async () => {
      state.lastJobAttempt = Date.now();
      const outcome = await fetchDirectory(context, fetchImpl);
      return context.operation.withDataWrite(() => applyDirectory(context, outcome, log));
    });
  } finally {
    state.running = false;
  }
}

const syncStates = new WeakMap<AppContext, SyncState>();
/** Whether a sync runs, shared by the tab's routes and the job. */
function syncState(context: AppContext): SyncState {
  const state = syncStates.get(context) ?? { running: false };
  syncStates.set(context, state);
  return state;
}

export function scheduleCivilizationSync(app: FastifyInstance, context: AppContext): void {
  const state = syncState(context);
  let timer: NodeJS.Timeout | null = null;
  const run = () => {
    void runScheduledSync(context, state, app.log)
      .catch((error: unknown) => app.log.error({ source: 'fetch', err: error }, 'The civilization list sync failed.'));
  };
  app.addHook('onReady', async () => {
    timer = setInterval(run, SYNC_CHECK_MS);
    timer.unref();
  });
  app.addHook('onClose', async () => {
    if (timer) clearInterval(timer);
  });
}

/** The Civilizations tab's routes (FET-5, FET-6). */
export function civilizationRoutes(context: AppContext): RouteDefinition[] {
  const state = syncState(context);
  const release = (request: { holdsCivilizationSync?: boolean }) => {
    if (request.holdsCivilizationSync) {
      request.holdsCivilizationSync = false;
      state.running = false;
    }
  };

  return [
    route({
      method: 'GET', url: '/api/admin/civilizations', auth: 'admin', writesData: false,
      operationId: 'listAdminCivilizations', tag: 'civilizations',
      summary: 'Lists every civilization in name order, with whether the article form offers it, the sync\'s markers and the sync\'s status.',
      schema: { response: { 200: AdminCivilizationListSchema } },
      handler: async () => ({
        items: repo.adminCivilizations(context.db),
        fetch: {
          available: context.config.civilizations.sourceUrl !== null,
          sourceUrl: context.config.civilizations.sourceUrl,
          syncIntervalHours: setting(context, 'civilizations.syncIntervalHours'),
          running: state.running,
          ...repo.listFetchStatus(context.db, 'civilizations'),
        },
      }),
    }),

    route({
      method: 'POST', url: '/api/admin/civilizations/sync', auth: 'admin', writesData: true, rateLimit: 'adminUploads',
      operationId: 'syncCivilizations', tag: 'civilizations',
      summary: 'Fetches the civilization directory now and applies it: new entries unselected, departed ones marked (FET-4, FET-5).',
      description: '`409 fetch_unavailable` while `civilizations.sourceUrl` is empty, `409 fetch_running` while another sync runs. '
        + 'A failed fetch answers 200 with `ok: false` and its reason code, and changes no entry.',
      // The request and the parsing run before the data write and outside the write lock (FET-5).
      prepare: async (request) => {
        setAudit(request, { targetType: 'civilizations', targetId: 'sync' });
        if (context.config.civilizations.sourceUrl === null) {
          throw new HttpError(409, 'fetch_unavailable', 'Syncing the civilization list is off: civilizations.sourceUrl is empty.');
        }
        if (state.running) throw new HttpError(409, 'fetch_running', 'A sync of the civilization list is already running.');
        state.running = true;
        request.holdsCivilizationSync = true;
        request.civilizationDirectory = await fetchDirectory(context);
      },
      // Only once the fetch and the apply have ended: a client that leaves early does not free the sync (FET-5).
      settle: release,
      schema: { response: { 200: CivilizationSyncResultSchema } },
      handler: async (request) => {
        const result = applyDirectory(context, request.civilizationDirectory!, request.log);
        setAudit(request, {
          details: result.ok ? { entries: result.entries, added: result.added, marked: result.marked } : { error: result.error },
        });
        return result;
      },
    }),

    route({
      method: 'POST', url: '/api/admin/civilizations/selection', auth: 'admin', writesData: true,
      operationId: 'selectCivilizations', tag: 'civilizations',
      summary: 'Selects or clears civilizations for the article form; either clears their New mark. Unknown IDs are ignored.',
      schema: { body: CivilizationSelectionBodySchema, response: { 200: CivilizationChangeResultSchema } },
      handler: async (request) => {
        const changed = repo.setCivilizationsSelected(context.db, request.body.ids, request.body.selected);
        setAudit(request, { targetType: 'civilizations', targetId: 'selection', details: { selected: request.body.selected, count: changed } });
        return { changed };
      },
    }),

    route({
      method: 'DELETE', url: '/api/admin/civilizations/:id', auth: 'admin', writesData: true,
      operationId: 'deleteAdminCivilization', tag: 'civilizations',
      summary: 'Deletes a civilization added by hand that no article names, such as a mistyped one.',
      description: '`409 civilization_from_directory` for an entry of the directory (clear it instead), '
        + '`409 civilization_in_use` while an article of any status names it.',
      schema: { params: IdParams, response: { 204: NoContent } },
      handler: async (request, reply) => {
        deleteCivilization(context, request, request.params.id);
        return reply.status(204).send(null);
      },
    }),

    route({
      method: 'POST', url: '/api/admin/civilizations/seen', auth: 'admin', writesData: true,
      operationId: 'markCivilizationsSeen', tag: 'civilizations',
      summary: 'Clears the New mark of every civilization a sync added.',
      schema: { response: { 200: CivilizationChangeResultSchema } },
      handler: async (request) => {
        const changed = repo.clearNewCivilizations(context.db);
        setAudit(request, { targetType: 'civilizations', targetId: 'seen', details: { count: changed } });
        return { changed };
      },
    }),
  ];
}
