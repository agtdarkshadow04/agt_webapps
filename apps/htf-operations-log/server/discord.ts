/** What the app posts to Discord: a log, once, when it is first published. The library `@agt/discord` queues and sends it. */
import type { DiscordMessage } from '@agt/discord/server/message';
import { queueDiscordMessage } from '@agt/discord/server/outbox';
import type { DiscordMessages } from '@agt/discord/server/sender';
import { discordStatus } from '@agt/discord/server/status';
import { agtStardate } from '../src/lib/logFields';
import type { OperationsLog } from '../src/lib/logs';
import { logExcerpt, logPlaces } from '../src/lib/logView';
import { logHref } from '../src/lib/pages';
import { SETTINGS } from './context';
import type { AppContext } from './context';
import { getPublishedLog } from './repository';
import { getManagedLog, wasPublished } from './repository/writing';

/** Only what everyone reads on the log's page. In English, like the log. */
export function announcement(log: OperationsLog): DiscordMessage {
  const date = log.endDate && log.endDate !== log.startDate ? `${log.startDate} – ${log.endDate}` : log.startDate;
  return {
    title: log.title,
    text: logExcerpt(log.body, 400),
    link: { label: 'Read full log', path: `/${logHref(log.id)}` },
    fields: [
      { name: 'Date', value: `${date} (stardate ${agtStardate(log.startDate)})` },
      { name: 'Place', value: logPlaces(log).join(' · '), inline: false },
      { name: 'Significance', value: log.significance },
      { name: 'Event type', value: log.eventType },
      { name: 'Reporting traveller', value: log.reportingTraveller },
    ],
  };
}

export const DISCORD_MESSAGES: DiscordMessages<AppContext> = {
  siteTitle: (context) => SETTINGS.setting(context, 'site.title'),
  /** Null once the log is no longer published: then it is not announced. */
  message: (context, { subjectId }) => {
    const log = getPublishedLog(context.db, subjectId);
    return log && announcement(log);
  },
  subjectTitle: (db, id) => getManagedLog(db, id)?.title ?? '',
};

/** Whether publishing the log now can announce it: only its first time, and only while the webhook works. */
export const canAnnounce = (context: AppContext, logId: string): boolean =>
  discordStatus(context, 'announce').available && !wasPublished(context.db, logId);

/** Queues the announcement in the transaction that publishes the log. Returns whether it did. */
export const queueAnnouncement = (context: AppContext, logId: string): boolean =>
  queueDiscordMessage(context, { webhook: 'announce', event: 'published', subjectId: logId, once: true });
