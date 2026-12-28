/**
 * The embed (#12, plan §8, spec §10.11): the one page other sites may frame, on the origins `embed.allowedOrigins`
 * lists, and its one API read. The read is public (`auth: 'none'`): it never reads a cookie and always reads at level
 * 0, so the embed shows only what a visitor may read, whoever looks at it (EMB-1). The core serves
 * the page at `/embed` with its framing headers (EMB-2), as `app.ts` tells it to.
 */
import { EMBED_DEFAULT_COUNT } from '../src/lib/embed';
import { fieldError } from '../src/lib/errors';
import { isUuidV4 } from '@agt/core/lib/validation';
import type { AppContext } from './context';
import { HttpError } from '@agt/core/server/http';
import { route } from '@agt/core/server/route';
import type { RouteDefinition } from '@agt/core/server/route';
import * as repo from './repository';
import { EmbedHeadlinesQuery, EmbedHeadlinesSchema } from './schemas';

/** The path of the embed page (EMB-1): the only response whose `frame-ancestors` may differ from `'none'`. */
export const EMBED_PATH = '/embed';

export function embedRoutes(context: AppContext): RouteDefinition[] {
  return [
    route({
      method: 'GET', url: '/api/embed/headlines', auth: 'none', writesData: false,
      operationId: 'listEmbedHeadlines', tag: 'public',
      summary: 'Lists the newest level-0 articles for the embed, by release date, in one category or all (EMB-1). Never reads a cookie.',
      schema: { querystring: EmbedHeadlinesQuery, response: { 200: EmbedHeadlinesSchema } },
      handler: async (request) => {
        const raw = (request.query.category ?? '').trim().toLowerCase();
        if (raw && !isUuidV4(raw)) {
          const error = fieldError('category', 'invalid_format', 'The category');
          throw new HttpError(400, 'validation_failed', error.message, [error]);
        }
        const category = raw ? repo.getCategory(context.db, raw) : null;
        return {
          items: repo.embedHeadlines(context.db, request.query.count ?? EMBED_DEFAULT_COUNT, category?.id ?? null),
          category: category ? { id: category.id, name: category.name } : null,
        };
      },
    }),
  ];
}
