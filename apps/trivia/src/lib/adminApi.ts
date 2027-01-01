/** The calls of the dashboard's own tabs. */
import { apiRequest } from '@agt/core/lib/client';
import type { CategoryUse } from './categories';
import type { AdminSeason, SeasonInput } from './seasons';
import type { SheetFile, SheetReport } from './sheetImport';

const CATEGORIES = '/api/admin/game-categories';
const SEASONS = '/api/admin/ranked-seasons';

export const listCategoryUses = (signal?: AbortSignal) => apiRequest<{ items: CategoryUse[] }>(CATEGORIES, { signal }).then(({ items }) => items);
export const saveCategoryUses = (items: CategoryUse[]) =>
  apiRequest<{ items: CategoryUse[] }>(CATEGORIES, { method: 'PUT', json: { items: items.map(({ id, daily, ranked }) => ({ id, daily, ranked })) } }).then((saved) => saved.items);

export const listSeasons = (signal?: AbortSignal) => apiRequest<{ items: AdminSeason[] }>(SEASONS, { signal }).then(({ items }) => items);
export const saveSeason = (before: AdminSeason | null, season: SeasonInput) => (before
  ? apiRequest(`${SEASONS}/${before.id}`, { method: 'PUT', json: { ...season, version: before.version } })
  : apiRequest(SEASONS, { method: 'POST', json: season }));
export const deleteSeason = ({ id, version }: AdminSeason) => apiRequest(`${SEASONS}/${id}?version=${version}`, { method: 'DELETE' });

export const importSheet = (files: Record<SheetFile, string>, preview: boolean) => apiRequest<SheetReport>('/api/admin/import', { method: 'POST', json: { ...files, preview } });
