/** What Dispatch adds to the server log at every start (LOG-8): features that are on but cannot work. */
import type { FastifyBaseLogger } from 'fastify';
import type { AppContext } from './context';
import { DISCORD_WEBHOOKS, discordMissingName, discordStatus } from './discord';

/** Discord (DSC-1): names what is missing, never a value. */
export function logUnavailable(log: FastifyBaseLogger, context: AppContext): void {
  for (const webhook of DISCORD_WEBHOOKS) {
    const status = discordStatus(context, webhook);
    if (status.enabled && !status.available) {
      const missing = status.missing.map((item) => discordMissingName(webhook, item));
      log.warn({ source: 'config', webhook, missing }, `Discord (${webhook}) is on but not available: set ${missing.join(', ')}.`);
    }
  }
}
