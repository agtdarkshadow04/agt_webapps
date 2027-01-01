/** The form of the write page: what it starts from, what it sends, and what in it differs from the article. Pure, no DOM. */
import { parseUploadUrl } from '@agt/core/lib/uploads';
import { APPROVED_STATUSES } from './articleRules';
import { REVISION_FIELDS, utcToday } from './articles';
import type { ManagedArticle, RevisionContent } from './articles';
import type { ApprovedFields, ArticleFields } from './writingApi';

/** The writer's fields, and an Editor's final level and Announce on Discord for an approved article. A private draft holds all of it. */
export type ArticleForm = {
  title: string;
  summary: string;
  body: string;
  releaseDate: string;
  location: string;
  categoryId: string;
  /** Empty for none. */
  civilizationId: string;
  suggestedLevel: number;
  /** The cover image (#9): the address of an upload, or one elsewhere. */
  coverUpload: string;
  coverUrl: string;
  coverAlt: string;
  securityLevel: number;
  announce: boolean;
};

export const EMPTY_FORM = (): ArticleForm => ({
  title: '', summary: '', body: '', releaseDate: utcToday(), location: '', categoryId: '', civilizationId: '', suggestedLevel: 0,
  coverUpload: '', coverUrl: '', coverAlt: '', securityLevel: 0, announce: false,
});

export const isApproved = ({ status }: ManagedArticle): boolean => APPROVED_STATUSES.includes(status);

/** Whether the member edits it by proposing (plan §4): a Reporter, once their article is published. */
export const isProposing = ({ actions }: ManagedArticle): boolean => !actions.includes('edit') && actions.includes('propose');

/**
 * Whether nobody else has what the form changes: a new article, one that is still a draft, or a proposed edit that was not
 * submitted. It may be incomplete, and saves itself.
 */
export const isOwnDraft = (article: ManagedArticle | null): boolean => article === null
  || (isProposing(article) ? !article.revision || article.revision.status === 'draft' : article.status === 'draft');

/** The form as the article has it, or for a Reporter as their proposed edit does. */
export function formOf(article: ManagedArticle): ArticleForm {
  const content: RevisionContent = isProposing(article) && article.revision ? article.revision.content : article;
  return {
    title: content.title, summary: content.summary, body: content.body, releaseDate: article.releaseDate, location: content.location,
    categoryId: article.category.id, civilizationId: article.civilization?.id ?? '', suggestedLevel: article.suggestedLevel,
    coverUpload: (article.coverUploadId && article.cover?.url) || '', coverUrl: article.coverUrl, coverAlt: article.coverAlt,
    securityLevel: article.securityLevel ?? article.suggestedLevel, announce: article.announce,
  };
}

/** The writer's fields, as an article takes them. */
export const fieldsOf = ({ civilizationId, coverUpload, securityLevel: _level, announce: _announce, ...form }: ArticleForm): ArticleFields =>
  ({ ...form, civilizationId: civilizationId || null, coverUploadId: parseUploadUrl(coverUpload)?.id ?? null });

/** What an Editor's save of an approved article sends besides. */
export const approvedFieldsOf = (article: ManagedArticle, { securityLevel, announce }: ArticleForm): Partial<ApprovedFields> =>
  (isApproved(article) ? { securityLevel, announce } : {});

export const contentOf = ({ title, summary, body, location }: ArticleForm): RevisionContent => ({ title, summary, body, location });

/** The fields that the member may change in this article, in the order of the form. */
export function editableFields(article: ManagedArticle): readonly (keyof ArticleForm)[] {
  if (isProposing(article)) return REVISION_FIELDS;
  return ['title', 'summary', 'body', 'releaseDate', 'location', 'categoryId', 'civilizationId', 'coverUpload', 'coverUrl', 'coverAlt',
    ...(isApproved(article) ? ['securityLevel', 'announce'] as const : ['suggestedLevel'] as const)];
}

/** A private draft in the form of the article as it is now. What the member may not change comes from the article. */
export function withDraft(article: ManagedArticle, draft: ArticleForm): ArticleForm {
  const form = formOf(article);
  return { ...form, ...Object.fromEntries(editableFields(article).map((field) => [field, draft[field]])) };
}

/** The fields in which the form differs from the article. Spaces around a line count for nothing: the server drops them. */
export function changedFormFields(article: ManagedArticle, form: ArticleForm): (keyof ArticleForm)[] {
  const stored = formOf(article);
  const valueOf = (from: ArticleForm, field: keyof ArticleForm) => (field === 'body' || typeof from[field] !== 'string' ? from[field] : from[field].trim());
  return editableFields(article).filter((field) => valueOf(stored, field) !== valueOf(form, field));
}
