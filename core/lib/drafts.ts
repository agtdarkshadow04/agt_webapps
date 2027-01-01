/** Drafts: what a member is writing and has not saved yet, kept for them alone. Their shapes, and the calls. */
import { apiRequest } from './client';

/** The form of a page where somebody writes. The app decides what else is in it. */
export type DraftContent = { title: string } & Record<string, unknown>;

/** The content that a draft changes, and the version of it that the member began with. */
export interface DraftTarget { id: string; version: number }

/** Names a draft as the browser has it: another window may have saved it since. */
export interface DraftRef { id: string; version: number }

export interface DraftItem extends DraftRef {
  /** Null for something new. */
  target: DraftTarget | null;
  title: string;
  updatedAt: string;
}

export interface Draft<Content extends DraftContent = DraftContent> extends DraftItem {
  content: Content;
}

const DRAFTS = '/api/member/drafts';
const draftPath = (id: string) => `${DRAFTS}/${encodeURIComponent(id)}`;

/** The member's drafts, the latest first, or only the one that changes `targetId`. */
export const listDrafts = (targetId: string | null = null, signal?: AbortSignal) =>
  apiRequest<{ items: DraftItem[] }>(targetId === null ? DRAFTS : `${DRAFTS}?targetId=${encodeURIComponent(targetId)}`, { signal }).then(({ items }) => items);

export const getDraft = <Content extends DraftContent>(id: string, signal?: AbortSignal) => apiRequest<Draft<Content>>(draftPath(id), { signal });

/** The member's draft of a change to this content, or null. */
export const getDraftOf = <Content extends DraftContent>(targetId: string, signal?: AbortSignal): Promise<Draft<Content> | null> =>
  listDrafts(targetId, signal).then(([item]) => (item ? getDraft<Content>(item.id, signal) : null));

/** Creates a draft, or replaces the one it is given. */
export const saveDraft = (draft: DraftRef | null, content: DraftContent, target: DraftTarget | null) =>
  apiRequest<{ draft: DraftItem }>(draft ? draftPath(draft.id) : DRAFTS, {
    method: draft ? 'PUT' : 'POST', json: { content, ...(target && { target }), ...(draft && { version: draft.version }) },
  }).then((body) => body.draft);

export const discardDraft = (id: string) => apiRequest<null>(draftPath(id), { method: 'DELETE' });
