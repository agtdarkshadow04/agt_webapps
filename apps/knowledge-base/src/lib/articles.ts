/** Articles: their shapes in the API, the rules of their fields, and who may do what. The browser and the server share them. */
import { coreFieldError } from '@agt/core/lib/errors';
import type { FieldError } from '@agt/core/lib/errors';
import { isSecurityLevel } from '@agt/core/lib/members';
import type { MemberSession, SecurityLevel } from '@agt/core/lib/members';
import { parseUploadUrl } from '@agt/core/lib/uploads';
import { errorsOf, lengthOf } from '@agt/core/lib/validation';
import { roleAtLeast } from './api';
import { TAG_LIMITS } from './tags';
import type { Tag } from './tags';

export interface ArticleInput {
  title: string;
  /** Markdown. */
  body: string;
  /** Readers at this level and above see the article; visitors read level 0. */
  securityLevel: SecurityLevel;
  tagIds: string[];
  /** The ID of an uploaded image. */
  thumbnailId: string | null;
}

export interface ArticleListItem {
  id: string;
  title: string;
  excerpt: string;
  securityLevel: SecurityLevel;
  /** Before all others in the list, except when it is sorted by relevance. */
  pinned: boolean;
  /** Only Moderators edit it. */
  protected: boolean;
  /** A Moderator has checked it. */
  verified: boolean;
  /** The address of an image, for the list. */
  thumbnail: string | null;
  /** In the order the writer chose. */
  tags: Tag[];
  createdBy: string;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface Article extends Omit<ArticleListItem, 'excerpt'> {
  body: string;
  /** Counts the changes. A change names the version it was made on, so nobody overwrites another's work unseen. */
  version: number;
}

/** A version of an article, in the list of its history. */
export interface VersionItem extends Pick<Article, 'version' | 'title' | 'securityLevel' | 'pinned' | 'protected' | 'verified' | 'thumbnail' | 'tags' | 'updatedBy' | 'updatedAt'> {
  /** The article as it is now. */
  current: boolean;
}

export interface VersionPage {
  /** Newest first, without those above the reader's level. */
  items: VersionItem[];
  nextCursor: number | null;
}

/** With its text. */
export interface ArticleVersion extends VersionItem {
  body: string;
}

/** What a writer has in the form, before they save it. */
export type DraftArticle = Pick<ArticleInput, 'title' | 'body' | 'securityLevel' | 'tagIds'> & {
  /** The address of the image, or empty. */
  thumbnail: string;
};

/** An article as its form begins with it. */
export const asDraft = ({ title, body, securityLevel, tags, thumbnail }: Article): DraftArticle =>
  ({ title, body, securityLevel, tagIds: tags.map(({ id }) => id), thumbnail: thumbnail ?? '' });

/** The ID of an article's thumbnail, as a change of the article names it. */
export const thumbnailIdOf = ({ thumbnail }: Pick<Article, 'thumbnail'>): string | null => (thumbnail === null ? null : parseUploadUrl(thumbnail)?.id ?? null);

export const ARTICLE_LIMITS = { title: { min: 3, max: 180 }, body: { min: 20, max: 250_000 } } as const;

function textError(field: 'title' | 'body', value: string, label: string) {
  const { min, max } = ARTICLE_LIMITS[field];
  if (!value.trim()) return coreFieldError(field, 'required', label);
  if (lengthOf(value) < min) return coreFieldError(field, 'too_short', label, { min });
  return lengthOf(value) > max ? coreFieldError(field, 'too_long', label, { max }) : null;
}

/** `level` is the writer's own: nobody writes what they could not read. */
export const articleErrors = ({ title, body, securityLevel, tagIds }: ArticleInput, level: SecurityLevel): FieldError[] => errorsOf(
  textError('title', title.trim(), 'The title'),
  textError('body', body, 'The text'),
  isSecurityLevel(securityLevel) && securityLevel <= level ? null : coreFieldError('securityLevel', 'not_allowed', 'The security level'),
  tagIds.length > TAG_LIMITS.forEachArticle ? coreFieldError('tagIds', 'too_many', 'The list of tags', { max: TAG_LIMITS.forEachArticle })
    : new Set(tagIds).size < tagIds.length ? coreFieldError('tagIds', 'not_allowed', 'The list of tags') : null,
);

/** What a Moderator does to an article besides editing it: the action's name in the address of its route, and what it sets. */
export const FLAG_ACTIONS = {
  pin: { flag: 'pinned', value: true },
  unpin: { flag: 'pinned', value: false },
  protect: { flag: 'protected', value: true },
  unprotect: { flag: 'protected', value: false },
  verify: { flag: 'verified', value: true },
  unverify: { flag: 'verified', value: false },
} as const;
export type FlagAction = keyof typeof FLAG_ACTIONS;
export type Flag = (typeof FLAG_ACTIONS)[FlagAction]['flag'];

type Member = Pick<MemberSession, 'role'>;

export const isModerator = ({ role }: Member): boolean => roleAtLeast(role, 'Moderator');

/** Of an article the member can read. */
export const canEdit = (member: Member, article: Pick<Article, 'protected'>): boolean => !article.protected || isModerator(member);
