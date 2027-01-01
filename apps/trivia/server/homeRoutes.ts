/** What the home page shows, in one answer. */
import { route } from '@agt/core/server/route';
import type { RouteDefinition } from '@agt/core/server/route';
import { dayOf } from '../src/lib/daily';
import type { HomeContent } from '../src/lib/api';
import type { AppContext } from './context';
import { dailyEnabled, dailyProgress, drawDaily } from './daily';
import { publicCategory } from './quiz';
import { rankedEnabled, topOfBoard } from './rankedBoard';
import { featuredCategoryId, listCategories } from './repository/categories';
import { archiveNumbers, recentlyApproved } from './repository/questions';
import { HomeSchema } from './schemas';

const RECENT_QUESTIONS = 5;
const BEST_RANKED = 3;
const DAY_MS = 86_400_000;

/** The category that a Moderator chose, or else another one each day (UTC). Only one that can be played. */
function featured({ db }: AppContext, now: Date): HomeContent['featured'] {
  // By ID, so that a new name does not move the others.
  const playable = listCategories(db).filter(({ questionCount }) => questionCount > 0).sort((a, b) => (a.id < b.id ? -1 : 1));
  if (!playable.length) return null;
  const id = featuredCategoryId(db);
  const chosen = playable.find((category) => category.id === id);
  return { category: publicCategory(chosen ?? playable[Math.floor(now.getTime() / DAY_MS) % playable.length]), chosen: chosen !== undefined };
}

export function homeContent(context: AppContext, memberId: string | null, now = new Date()): HomeContent {
  return {
    featured: featured(context, now),
    archive: archiveNumbers(context.db),
    recentQuestions: recentlyApproved(context.db, RECENT_QUESTIONS),
    daily: dailyEnabled(context) ? { questionCount: drawDaily(context, dayOf(now)).length, ...dailyProgress(context, memberId, now) } : null,
    board: rankedEnabled(context) ? topOfBoard(context, BEST_RANKED, now) : null,
  };
}

export function homeRoutes(context: AppContext): RouteDefinition[] {
  return [
    route({
      method: 'GET', url: '/api/home', auth: 'viewer', writesData: false,
      operationId: 'getHome', tag: 'quiz', summary: 'Returns what the home page shows; a member also gets their attempt at the Daily Challenge and their streak.',
      schema: { response: { 200: HomeSchema } },
      handler: async ({ viewer }) => homeContent(context, viewer?.id ?? null),
    }),
  ];
}
