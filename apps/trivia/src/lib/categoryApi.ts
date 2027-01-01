/** Managing the categories in the browser. */
import { apiRequest } from '@agt/core/lib/client';
import type { CategoryInput, ManagedCategory } from './categories';

const CATEGORIES = '/api/member/categories';
const pathOf = (id: string) => `${CATEGORIES}/${encodeURIComponent(id)}`;

export const listManagedCategories = (signal?: AbortSignal) => apiRequest<{ items: ManagedCategory[] }>(CATEGORIES, { signal }).then(({ items }) => items);

/** Changes `category`, or creates one without it. */
export const saveCategory = (category: ManagedCategory | null, input: CategoryInput) => (category
  ? apiRequest<unknown>(pathOf(category.id), { method: 'PUT', json: { version: category.version, ...input } })
  : apiRequest<unknown>(CATEGORIES, { method: 'POST', json: input }));

export const deleteCategory = ({ id, version }: ManagedCategory) => apiRequest<void>(`${pathOf(id)}?version=${version}`, { method: 'DELETE' });

export const moveQuestions = ({ id }: ManagedCategory, targetCategoryId: string) =>
  apiRequest<{ moved: number; sameText: number }>(`${pathOf(id)}/move-questions`, { method: 'POST', json: { targetCategoryId } });

/** Null for another category each day. */
export const featureCategory = (categoryId: string | null) => apiRequest<void>('/api/member/featured-category', { method: 'PUT', json: { categoryId } });
