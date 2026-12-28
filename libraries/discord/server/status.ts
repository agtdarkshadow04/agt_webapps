/** Whether each webhook is on and can work (DSC-1). */
import { Type } from '@sinclair/typebox';
import type { FastifyBaseLogger } from 'fastify';
import { defineSettings } from '@agt/core/server/settings';
import { discordMissingName } from '../lib/discord';
import type { DiscordWebhookStatus } from '../lib/discord';
import type { DiscordContext } from './config';

/** The names of the app's webhooks. */
export const webhookNames = (context: DiscordContext): string[] => Object.keys(context.discordWebhooks);

/** A webhook is available while its switch is on and its URL and `site.publicUrl` are set. */
export function discordStatus(context: DiscordContext, webhook: string): DiscordWebhookStatus {
  const missing: DiscordWebhookStatus['missing'] = [];
  if (!context.discordWebhooks[webhook]) missing.push('webhookUrl');
  if (!context.config.publicUrl) missing.push('publicUrl');
  const key = `discord.${webhook}.enabled`;
  const enabled = defineSettings({ [key]: { schema: Type.Boolean(), default: false, description: '' } }).setting(context, key) as boolean;
  return { name: webhook, enabled, available: enabled && missing.length === 0, missing };
}

/** For the app's `logWarnings`: each webhook that is on but cannot work, naming what is missing, never a value. */
export function logDiscordUnavailable(log: Pick<FastifyBaseLogger, 'warn'>, context: DiscordContext): void {
  for (const webhook of webhookNames(context)) {
    const status = discordStatus(context, webhook);
    if (!status.enabled || status.available) continue;
    const missing = status.missing.map((item) => discordMissingName(context.config.app, webhook, item));
    log.warn({ source: 'config', webhook, missing }, `Discord (${webhook}) is on but not available: set ${missing.join(', ')}.`);
  }
}
