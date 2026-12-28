/** The messages waiting for Discord, and what became of them (DSC-4): the library's table and all of its SQL. */
import { randomUUID } from 'node:crypto';
import { assertDataWrite } from '@agt/core/server/dataWrite';
import type { LibrarySchema } from '@agt/core/server/schema';
import type { Db } from '@agt/core/server/sqlite';
import type { DiscordContext } from './config';
import outbox from './migrations/0001_discord_outbox.sql';
import { discordStatus } from './status';

/** Its table. An app puts it in the `libraries` of its `AppSchema`. Never edit a released migration; add a new one. */
export const DISCORD_SCHEMA: LibrarySchema = {
  owner: 'discord',
  migrations: [{ version: 1, name: '0001_discord_outbox', sql: outbox }],
  tables: ['discord_outbox'],
};

type Status = 'pending' | 'sent' | 'failed';

export interface OutboxRow {
  id: string;
  webhook: string;
  /** What happened, in the app's words. */
  event: string;
  /** The content the message is about. */
  subjectId: string;
  attempts: number;
  lastError: string;
  updatedAt: string;
}

const SELECT = `SELECT id, webhook, event, subject_id AS subjectId, attempts, last_error AS lastError, updated_at AS updatedAt
  FROM discord_outbox`;
const now = () => new Date().toISOString();

/**
 * Queues a message in the transaction of the event that causes it, while the webhook is available. With `once`, a second
 * message of the same event about the same content is never queued. Returns whether one was.
 */
export function queueDiscordMessage(
  context: DiscordContext, message: { webhook: string; event: string; subjectId: string; once?: boolean },
): boolean {
  assertDataWrite('queueDiscordMessage()');
  if (!discordStatus(context, message.webhook).available) return false;
  const at = now();
  return context.db.prepare(`INSERT INTO discord_outbox (id, webhook, event, subject_id, once, status, next_attempt_at, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 'pending', ?, ?, ?) ON CONFLICT DO NOTHING`)
    .run(randomUUID(), message.webhook, message.event, message.subjectId, message.once ? 1 : 0, at, at, at).changes > 0;
}

/** Deletes the messages about content that is deleted for good. The app calls it in the same transaction. */
export function deleteDiscordMessages(db: Db, subjectId: string): void {
  assertDataWrite('deleteDiscordMessages()');
  db.prepare('DELETE FROM discord_outbox WHERE subject_id = ?').run(subjectId);
}

/** For the app's `onRestore`: restoring an old backup must not post old news. */
export function giveUpRestoredMessages(db: Db): void {
  assertDataWrite('giveUpRestoredMessages()');
  db.prepare("UPDATE discord_outbox SET status = 'failed', last_error = 'restored', updated_at = ? WHERE status = 'pending'").run(now());
}

/** Gives up a webhook's waiting messages, once it is turned off. */
export function giveUpMessages(db: Db, webhook: string, reason: string): void {
  assertDataWrite('giveUpMessages()');
  db.prepare("UPDATE discord_outbox SET status = 'failed', last_error = ?, updated_at = ? WHERE webhook = ? AND status = 'pending'")
    .run(reason, now(), webhook);
}

export const hasPendingMessages = (db: Db, webhook: string): boolean =>
  db.prepare("SELECT 1 FROM discord_outbox WHERE webhook = ? AND status = 'pending' LIMIT 1").get(webhook) !== undefined;

/** The waiting messages of a webhook that are due at `at`, oldest first. */
export function dueMessages(db: Db, webhook: string, at: string, limit: number): OutboxRow[] {
  return db.prepare(`${SELECT} WHERE status = 'pending' AND webhook = ? AND next_attempt_at <= ?
    ORDER BY next_attempt_at, created_at, rowid LIMIT ?`).all(webhook, at, limit) as OutboxRow[];
}

/** Drops a message that may no longer be sent. */
export function dropMessage(db: Db, id: string): void {
  assertDataWrite('dropMessage()');
  db.prepare('DELETE FROM discord_outbox WHERE id = ?').run(id);
}

/**
 * Claims a message before it is sent: counts the send and moves its next attempt to after the backoff, so a result that
 * cannot be recorded never makes the next run post an accepted message again at once.
 */
export function claimMessage(db: Db, id: string, nextAttemptAt: string): void {
  assertDataWrite('claimMessage()');
  db.prepare(`UPDATE discord_outbox SET attempts = attempts + 1, next_attempt_at = ?, updated_at = ? WHERE id = ? AND status = 'pending'`)
    .run(nextAttemptAt, now(), id);
}

/** Records the result of a claimed send: `sent`, `pending` again (at the claim's next attempt unless given), or `failed`. */
export function recordSend(db: Db, id: string, result: { status: Status; error: string; nextAttemptAt?: string }): void {
  assertDataWrite('recordSend()');
  db.prepare(`UPDATE discord_outbox SET status = ?, last_error = ?, next_attempt_at = coalesce(?, next_attempt_at), updated_at = ?
    WHERE id = ? AND status = 'pending'`).run(result.status, result.error, result.nextAttemptAt ?? null, now(), id);
}

/** A webhook's messages by status (DSC-5). */
export function messageCounts(db: Db, webhook: string): Record<Status, number> {
  const rows = db.prepare('SELECT status, count(*) AS n FROM discord_outbox WHERE webhook = ? GROUP BY status').all(webhook) as { status: Status; n: number }[];
  return { pending: 0, sent: 0, failed: 0, ...Object.fromEntries(rows.map(({ status, n }) => [status, n])) };
}

/** The latest messages given up, newest first. */
export const failedMessages = (db: Db, limit: number): OutboxRow[] =>
  db.prepare(`${SELECT} WHERE status = 'failed' ORDER BY updated_at DESC, id LIMIT ?`).all(limit) as OutboxRow[];
