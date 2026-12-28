/** The calls for tags. */
import { apiRequest } from '@agt/core/lib/client';
import type { Tag, TagInput } from './tags';

const memberTag = ({ id }: Pick<Tag, 'id'>) => `/api/member/tags/${encodeURIComponent(id)}`;

export const listTags = (signal?: AbortSignal) => apiRequest<{ items: Tag[] }>('/api/tags', { signal }).then((body) => body.items);

/** Creates a tag, or changes the one it is given. */
export const saveTag = (tag: Tag | null, input: TagInput) =>
  apiRequest<{ tag: Tag }>(tag ? memberTag(tag) : '/api/member/tags', { method: tag ? 'PUT' : 'POST', json: input }).then((body) => body.tag);

export const deleteTag = (tag: Tag) => apiRequest<null>(memberTag(tag), { method: 'DELETE' });
