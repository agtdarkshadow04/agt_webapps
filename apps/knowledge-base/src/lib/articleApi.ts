/** The calls of the articles' pages. */
import { apiRequest } from '@agt/core/lib/client';
import { listParams } from './articleList';
import type { ArticlePage, ListQuery } from './articleList';
import type { Article, ArticleInput, ArticleVersion, FlagAction, VersionPage } from './articles';

type Saved = { article: Article };

const memberArticle = ({ id }: Pick<Article, 'id'>) => `/api/member/articles/${encodeURIComponent(id)}`;

export function listArticles(query: ListQuery, cursor: string | null, signal?: AbortSignal) {
  const params = listParams(query);
  if (cursor) params.set('cursor', cursor);
  return apiRequest<ArticlePage>(`/api/articles${params.size > 0 ? `?${params}` : ''}`, { signal });
}

export const getArticle = (id: string, signal?: AbortSignal) => apiRequest<Article>(`/api/articles/${encodeURIComponent(id)}`, { signal });

/** Creates an article, or replaces the one it is given at that version. */
export const saveArticle = (article: Article | null, input: ArticleInput) => apiRequest<Saved>(article ? memberArticle(article) : '/api/member/articles', {
  method: article ? 'PUT' : 'POST', json: article ? { ...input, version: article.version } : input,
}).then((body) => body.article);

export const flagArticle = (article: Article, action: FlagAction) =>
  apiRequest<Saved>(`${memberArticle(article)}/${action}`, { method: 'POST', json: { version: article.version } }).then((body) => body.article);

export const deleteArticle = (article: Article) => apiRequest<null>(`${memberArticle(article)}?version=${article.version}`, { method: 'DELETE' });

const versions = (id: string) => `${memberArticle({ id })}/versions`;

export const listVersions = (id: string, cursor: number | null, signal?: AbortSignal) =>
  apiRequest<VersionPage>(`${versions(id)}${cursor === null ? '' : `?cursor=${cursor}`}`, { signal });

export const getVersion = (id: string, version: number, signal?: AbortSignal) => apiRequest<ArticleVersion>(`${versions(id)}/${version}`, { signal });

/** Makes an earlier version the newest one, if the article is still at `current`. */
export const restoreVersion = (id: string, version: number, current: number) =>
  apiRequest<Saved>(`${versions(id)}/${version}/restore`, { method: 'POST', json: { version: current } }).then((body) => body.article);
