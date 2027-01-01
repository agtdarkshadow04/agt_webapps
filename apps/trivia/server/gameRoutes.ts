/** What the Admin decides about Ranked mode and the Daily Challenge besides the settings: their categories, and the seasons. */
import { isUuidV4 } from '@agt/core/lib/validation';
import { setAudit } from '@agt/core/server/audit';
import { HttpError } from '@agt/core/server/http';
import { route } from '@agt/core/server/route';
import type { RouteDefinition } from '@agt/core/server/route';
import { NoContent } from '@agt/core/server/schemas';
import type { FieldError } from '../src/lib/errors';
import { checkSeason, seasonError, seasonStatus } from '../src/lib/seasons';
import type { AdminSeason, SeasonInput } from '../src/lib/seasons';
import type { AppContext } from './context';
import { categoryUses, setCategoryUses } from './repository/categories';
import * as repo from './repository/seasons';
import { CategoryUsesResultSchema, CategoryUsesSchema, SeasonInputSchema, SeasonListSchema, SeasonParams, SeasonReplaceSchema, SeasonResultSchema, SeasonVersionQuery } from './schemas';

const CATEGORIES = '/api/admin/game-categories';
const SEASONS = '/api/admin/ranked-seasons';

const conflict = () => new HttpError(409, 'conflict', 'The season has changed meanwhile. Load it again.');

export function gameRoutes({ db }: AppContext): RouteDefinition[] {
  const shown = (season: repo.StoredSeason): AdminSeason => ({ ...season, status: seasonStatus(season, new Date()) });
  function find(id: string): repo.StoredSeason {
    const season = isUuidV4(id) ? repo.getSeason(db, id.toLowerCase()) : undefined;
    if (!season) throw new HttpError(404, 'not_found', 'There is no such season.');
    return season;
  }

  /** The season as it is stored. Once it has started its start stays, and once it has ended its end too: its board and Hall of Fame count on them. */
  function checked(raw: SeasonInput, before: repo.StoredSeason | null): SeasonInput {
    const { season, errors } = checkSeason(raw);
    const problems: FieldError[] = [...errors];
    if (errors.length === 0) {
      const now = new Date();
      const status = before ? seasonStatus(before, now) : 'upcoming';
      const past = (field: 'startsAt' | 'endsAt') => season[field] < now.toISOString();
      if (status === 'upcoming') {
        if (past('startsAt')) problems.push(seasonError('startsAt', 'in_the_past'));
      } else {
        if (season.startsAt !== before!.startsAt) problems.push(seasonError('startsAt', 'locked'));
        if (status === 'finished' && season.endsAt !== before!.endsAt) problems.push(seasonError('endsAt', 'locked'));
        if (status === 'running' && past('endsAt')) problems.push(seasonError('endsAt', 'in_the_past'));
      }
      const other = problems.length === 0 ? repo.overlappingSeason(db, season, before?.id ?? null) : undefined;
      if (other) problems.push(seasonError(other.startsAt < season.startsAt ? 'startsAt' : 'endsAt', 'season_overlap', { name: other.name }));
    }
    if (problems.length > 0) throw new HttpError(400, 'validation_failed', 'The season is not complete or has mistakes.', problems);
    return season;
  }

  return [
    route({
      method: 'GET', url: CATEGORIES, auth: 'admin', writesData: false,
      operationId: 'listGameCategories', tag: 'categories', summary: 'Lists the categories, with whether the Daily Challenge and ranked runs draw from each.',
      schema: { response: { 200: CategoryUsesResultSchema } },
      handler: async () => ({ items: categoryUses(db) }),
    }),

    route({
      method: 'PUT', url: CATEGORIES, auth: 'admin', writesData: true,
      operationId: 'replaceGameCategories', tag: 'categories', summary: 'Chooses the categories of the Daily Challenge and of ranked runs.',
      description: 'A category that the list does not name stays as it is, and one that does not exist any more is left out. New categories are in both.',
      schema: { body: CategoryUsesSchema, response: { 200: CategoryUsesResultSchema } },
      handler: async (request) => {
        const before = new Map(categoryUses(db).map((category) => [category.id, category]));
        const changed = request.body.items.map((item) => ({ ...item, id: item.id.toLowerCase() }))
          .filter(({ id, daily, ranked }) => before.has(id) && (before.get(id)!.daily !== daily || before.get(id)!.ranked !== ranked));
        setCategoryUses(db, changed);
        setAudit(request, { targetType: 'category', details: { changed: changed.map(({ id, daily, ranked }) => ({ name: before.get(id)!.name, daily, ranked })) } });
        return { items: categoryUses(db) };
      },
    }),

    route({
      method: 'GET', url: SEASONS, auth: 'admin', writesData: false,
      operationId: 'listSeasons', tag: 'ranked', summary: 'Lists the ranked seasons, the latest first.',
      schema: { response: { 200: SeasonListSchema } },
      handler: async () => ({ items: repo.listSeasons(db).map(shown), nextCursor: null }),
    }),

    route({
      method: 'POST', url: SEASONS, auth: 'admin', writesData: true,
      operationId: 'createSeason', tag: 'ranked', summary: 'Plans a ranked season.',
      description: 'It starts now or later, and overlaps no other one (`in_the_past`, `season_overlap`).',
      schema: { body: SeasonInputSchema, response: { 201: SeasonResultSchema } },
      handler: async (request, reply) => {
        const season = checked(request.body, null);
        const id = repo.insertSeason(db, season);
        setAudit(request, { targetType: 'ranked_season', targetId: id, details: { name: season.name } });
        return reply.code(201).send({ season: shown(find(id)), notices: [] });
      },
    }),

    route({
      method: 'PUT', url: `${SEASONS}/:id`, auth: 'admin', writesData: true,
      operationId: 'replaceSeason', tag: 'ranked', summary: 'Changes a ranked season.',
      description: 'A season that runs keeps its start, and one that has ended its end too (`locked`).',
      schema: { params: SeasonParams, body: SeasonReplaceSchema, response: { 200: SeasonResultSchema } },
      handler: async (request) => {
        const { version, ...raw } = request.body;
        const before = find(request.params.id);
        if (before.version !== version) throw conflict();
        const season = checked(raw, before);
        if (!repo.updateSeason(db, before.id, version, season)) throw conflict();
        const changed = (['name', 'startsAt', 'endsAt'] as const).filter((field) => season[field] !== before[field]);
        setAudit(request, { targetType: 'ranked_season', targetId: before.id, details: { name: season.name, changed } });
        return { season: shown(find(before.id)), notices: [] };
      },
    }),

    route({
      method: 'DELETE', url: `${SEASONS}/:id`, auth: 'admin', writesData: true,
      operationId: 'deleteSeason', tag: 'ranked', summary: 'Deletes a ranked season that has not started: `409 season_started` otherwise.',
      schema: { params: SeasonParams, querystring: SeasonVersionQuery, response: { 204: NoContent } },
      handler: async (request, reply) => {
        const season = find(request.params.id);
        if (season.version !== request.query.version) throw conflict();
        if (seasonStatus(season, new Date()) !== 'upcoming') throw new HttpError(409, 'season_started', 'The season has started, so it stays. It can be renamed.');
        if (!repo.deleteSeason(db, season.id, season.version)) throw conflict();
        setAudit(request, { targetType: 'ranked_season', targetId: season.id, details: { name: season.name } });
        return reply.code(204).send(null);
      },
    }),
  ];
}
