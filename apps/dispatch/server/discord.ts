/**
 * What Dispatch posts to Discord (#11, docs/PLAN.md §7, spec §10.9). Two webhooks, both off by default: `announce` posts
 * a level-0 article an Editor chose to announce when it first goes live, and `staff` tells Editors that something waits
 * for them, without its title, text or author (DSC-3). The library `@agt/discord` queues and sends the messages.
 */
import { queueDiscordMessage } from '@agt/discord/server/outbox';
import type { DiscordMessage } from '@agt/discord/server/message';
import type { DiscordMessages } from '@agt/discord/server/sender';
import { agtDate } from '../src/lib/articles';
import type { Article } from '../src/lib/articles';
import type { AppContext } from './context';
import { setting } from './context';
import * as repo from './repository';
import type { ArticleRecord } from './repository';

/** An announcement: only fields a visitor reads. In English, like the article it quotes. */
export const announcement = (article: Article): DiscordMessage => ({
  title: article.title,
  text: article.summary,
  link: { label: 'Read the article', path: `/?article=${encodeURIComponent(article.id)}` },
  image: article.cover?.url,
  fields: [
    { name: 'Earth date', value: article.releaseDate },
    { name: 'AGT date', value: agtDate(article.releaseDate) },
    { name: 'Category', value: article.category.name },
  ],
});

/** What waits for Editors. */
const STAFF_EVENTS = {
  submitted: {
    text: (article: string) => `A ${article} is waiting for review.`, page: 'review',
    waits: (_context: AppContext, record: ArticleRecord) => record.status === 'submitted',
  },
  revision: {
    text: (article: string) => `A proposed edit of a ${article} is waiting for review.`, page: 'review',
    waits: (context: AppContext, record: ArticleRecord) => repo.getUndecidedRevision(context.db, record.id)?.status === 'submitted',
  },
  deletion_request: {
    text: (article: string) => `A deletion request for a ${article} is waiting.`, page: 'deletions',
    waits: (context: AppContext, record: ArticleRecord) => repo.latestDeletionRequest(context.db, record.id)?.status === 'open',
  },
};
export type StaffEvent = keyof typeof STAFF_EVENTS;

/** A staff message: what kind of item, its level and category; never its title, summary, body or author. */
export function staffMessage(record: Pick<ArticleRecord, 'securityLevel' | 'suggestedLevel' | 'category'>, event: StaffEvent): DiscordMessage {
  const { text, page } = STAFF_EVENTS[event];
  return {
    text: text(`level-${record.securityLevel ?? record.suggestedLevel} article in ${record.category.name}`),
    link: { label: 'Open the queue', path: `/?page=${page}` },
  };
}

export const DISCORD_MESSAGES: DiscordMessages<AppContext> = {
  siteTitle: (context) => setting(context, 'site.title'),
  /**
   * An announcement's article must still be published at level 0 and marked to announce; a staff message's item must
   * still be waiting.
   */
  message: (context, { webhook, event, subjectId }) => {
    const record = repo.getArticleRecord(context.db, subjectId);
    if (!record || record.deletedAt !== null) return null;
    if (webhook === 'announce') {
      const article = record.announce ? repo.readableArticle(context.db, subjectId, 0) : null;
      return article && announcement(article);
    }
    return STAFF_EVENTS[event as StaffEvent].waits(context, record) ? staffMessage(record, event as StaffEvent) : null;
  },
  subjectTitle: (db, articleId) => repo.getArticleRecord(db, articleId)?.title ?? '',
};

/**
 * Queues the announcement of an article that has just gone live for the first time, in that write's transaction: only at
 * level 0 with **Announce on Discord** ticked, and only once per article.
 */
export function queueAnnouncement(context: AppContext, article: Pick<ArticleRecord, 'id' | 'announce' | 'securityLevel'>): void {
  if (article.announce && article.securityLevel === 0) {
    queueDiscordMessage(context, { webhook: 'announce', event: 'published', subjectId: article.id, once: true });
  }
}

/** Queues a staff message in the transaction of its event. */
export function queueStaffMessage(context: AppContext, articleId: string, event: StaffEvent): void {
  queueDiscordMessage(context, { webhook: 'staff', event, subjectId: articleId });
}
