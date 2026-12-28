/** Discord webhooks: names both sides use, and the Admin's calls (DSC-5). */
import { apiRequest } from '@agt/core/lib/client';
import { envName } from '@agt/core/lib/names';

/** One webhook's status (DSC-1). */
export interface DiscordWebhookStatus {
  name: string;
  enabled: boolean;
  /** On, with its URL and `site.publicUrl` set: messages are sent. */
  available: boolean;
  missing: ('webhookUrl' | 'publicUrl')[];
}

export interface DiscordOverview {
  webhooks: (DiscordWebhookStatus & { counts: { pending: number; sent: number; failed: number } })[];
  /** The latest messages given up, newest first. */
  failed: {
    id: string;
    webhook: string;
    event: string;
    subjectId: string;
    subjectTitle: string;
    attempts: number;
    /** `timeout`, `network`, `rate_limited`, `http_<status>`, `restored` or `unavailable`. */
    error: string;
    updatedAt: string;
  }[];
}

/** The secret with a webhook's URL (DSC-1). `app` is the app's package name. */
export const webhookVariable = (app: string, webhook: string): string => envName(app, `DISCORD_${webhook.toUpperCase()}_WEBHOOK_URL`);

/** Where the operator sets a missing item. */
export const discordMissingName = (app: string, webhook: string, missing: DiscordWebhookStatus['missing'][number]): string =>
  (missing === 'webhookUrl' ? webhookVariable(app, webhook) : 'site.publicUrl');

export const discordOverview = () => apiRequest<DiscordOverview>('/api/admin/discord');

export const sendDiscordTest = (webhook: string) =>
  apiRequest<{ sent: boolean; error: string | null }>('/api/admin/discord/test', { method: 'POST', json: { webhook } });

/** The reason code's kind; `http_<status>` keeps its status. */
export function discordReason(code: string): { key: 'timeout' | 'network' | 'rate_limited' | 'http' | 'restored' | 'unavailable' | 'other'; status?: string } {
  const http = /^http_(\d{3})$/.exec(code);
  if (http) return { key: 'http', status: http[1] };
  if (code === 'timeout' || code === 'network' || code === 'rate_limited' || code === 'restored' || code === 'unavailable') return { key: code };
  return { key: 'other' };
}
