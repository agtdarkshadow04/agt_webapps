/** Sends the waiting messages, outside any data write (DSC-4). */
import type { FastifyInstance } from 'fastify';
import { HttpError } from '@agt/core/server/http';
import type { Db } from '@agt/core/server/sqlite';
import { DiscordClient } from './client';
import type { DiscordContext } from './config';
import { discordPayload } from './message';
import type { DiscordMessage } from './message';
import { claimMessage, dropMessage, dueMessages, giveUpMessages, hasPendingMessages, recordSend } from './outbox';
import { discordStatus, webhookNames } from './status';

/** What an app tells the library about its messages. Its webhooks are those of `context.discordWebhooks`. */
export interface DiscordMessages<Context extends DiscordContext> {
  /** The site's name on a message. */
  siteTitle: (context: Context) => string;
  /**
   * The message as it may be sent now, or null when it may no longer be: the content is gone, is no longer visible to
   * those who read the channel, or no longer waits for anyone (the check before sending).
   */
  message: (context: Context, queued: { webhook: string; event: string; subjectId: string }) => DiscordMessage | null;
  /** What the content is called now, for the Admin's list of messages given up. */
  subjectTitle: (db: Db, subjectId: string) => string;
}

/** Sends of one message in all, the first included. */
export const DISCORD_MAX_ATTEMPTS = 5;
/** How often the sender looks for due messages: at least once a minute. */
export const DISCORD_SEND_INTERVAL_MS = 30_000;
/** Messages sent per webhook and run, so a backlog never floods a channel at once. */
const BATCH = 5;
const SENDER_JOB = { name: 'discordSender', writesData: false } as const;

/** Seconds before the next send after `attempts` failed ones: 1, 2, 4, 8 minutes … at most an hour. */
export const backoffSeconds = (attempts: number): number => Math.min(3600, 60 * 2 ** Math.max(0, attempts - 1));

const secondsFromNow = (seconds: number) => new Date(Date.now() + seconds * 1000).toISOString();

export interface SenderLog { warn(details: Record<string, unknown>, message: string): void }

/**
 * Records a send's result once Discord has answered. A backup longer than the write wait makes `withDataWrite()`
 * give up; the result is then recorded once the backup is over rather than dropped, so an accepted message is
 * never sent again.
 */
async function recordResult(lock: DiscordContext['operation'], write: () => void): Promise<void> {
  for (;;) {
    try {
      await lock.withDataWrite(write);
      return;
    } catch (error) {
      // A restore that has begun gives up every waiting message itself.
      if (lock.maintenance) return;
      // The write wait ran out during a backup (the backup may have ended since): try again.
      if (!(error instanceof HttpError && error.code === 'maintenance')) throw error;
    }
  }
}

/** Sends the due messages of every available webhook, a few at a time. Returns how many Discord took. */
export async function sendDueMessages<Context extends DiscordContext>(
  context: Context, messages: DiscordMessages<Context>, log: SenderLog, at = new Date(),
): Promise<number> {
  const { publicUrl } = context.config;
  const lock = context.operation;
  let sent = 0;
  for (const webhook of webhookNames(context)) {
    const url = context.discordWebhooks[webhook];
    if (!discordStatus(context, webhook).available || !url || !publicUrl) {
      // Turned off, or without its URL or site.publicUrl: what was waiting is given up, so turning it on again
      // weeks later never posts old news.
      if (hasPendingMessages(context.db, webhook)) await lock.withDataWrite(() => giveUpMessages(context.db, webhook, 'unavailable'));
      continue;
    }
    const client = new DiscordClient(url, context.config.discord.timeoutSeconds);
    for (const row of dueMessages(context.db, webhook, at.toISOString(), BATCH)) {
      // A backup or restore has begun: the run ends here, so a restore waits for at most the one send in flight.
      if (lock.state !== 'idle') return sent;
      const message = messages.message(context, row);
      if (!message) {
        await lock.withDataWrite(() => dropMessage(context.db, row.id));
        continue;
      }
      const attempts = row.attempts + 1;
      // Claimed first, in its own short write: if the result below were lost, the message waits out its backoff
      // instead of being posted again by the next run.
      await lock.withDataWrite(() => claimMessage(context.db, row.id, secondsFromNow(backoffSeconds(attempts))));
      const result = await client.send(discordPayload(message, { publicUrl, title: messages.siteTitle(context) }));
      await recordResult(lock, () => {
        if (result.ok) {
          recordSend(context.db, row.id, { status: 'sent', error: '' });
          return;
        }
        if (attempts >= DISCORD_MAX_ATTEMPTS) {
          recordSend(context.db, row.id, { status: 'failed', error: result.reason });
          log.warn({ source: 'discord', webhook, event: row.event, subjectId: row.subjectId, error: result.reason, attempts },
            `A Discord message (${webhook}, ${row.event}) failed ${attempts} times (${result.reason}) and was given up.`);
          return;
        }
        recordSend(context.db, row.id, {
          status: 'pending', error: result.reason,
          ...(result.retryAfterSeconds === undefined ? {} : { nextAttemptAt: secondsFromNow(result.retryAfterSeconds) }),
        });
      });
      if (result.ok) sent += 1;
      // Discord asks the app to wait: the rest of this webhook's messages wait for a later run.
      if (!result.ok && result.reason === 'rate_limited') break;
    }
  }
  return sent;
}

/** For the app's `start`: runs the sender while the app runs; a run is skipped during a restore (BAK-8). */
export function scheduleDiscordSender<Context extends DiscordContext>(app: FastifyInstance, context: Context, messages: DiscordMessages<Context>): void {
  let timer: NodeJS.Timeout | null = null;
  let running = false;
  const run = () => {
    if (running) return;
    running = true;
    void context.operation.runJob(SENDER_JOB, () => sendDueMessages(context, messages, app.log))
      .catch((error: unknown) => app.log.error({ source: 'discord', err: error }, 'The Discord sender failed.'))
      .finally(() => { running = false; });
  };
  app.addHook('onReady', async () => {
    timer = setInterval(run, DISCORD_SEND_INTERVAL_MS);
    timer.unref();
  });
  app.addHook('onClose', async () => {
    if (timer) clearInterval(timer);
  });
}
