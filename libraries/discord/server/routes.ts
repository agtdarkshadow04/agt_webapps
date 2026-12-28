/** The Admin's Discord tab (DSC-5): `GET /api/admin/discord` and `POST /api/admin/discord/test`. */
import { Type } from '@sinclair/typebox';
import { setAudit } from '@agt/core/server/audit';
import { HttpError } from '@agt/core/server/http';
import { route } from '@agt/core/server/route';
import type { RouteDefinition } from '@agt/core/server/route';
import { DiscordClient } from './client';
import type { DiscordContext } from './config';
import { testPayload } from './message';
import { failedMessages, messageCounts } from './outbox';
import type { DiscordMessages } from './sender';
import { discordStatus, webhookNames } from './status';

/** How many messages given up the tab lists. */
const FAILED_SHOWN = 20;

const StatusSchema = Type.Object({
  webhooks: Type.Array(Type.Object({
    name: Type.String({ description: 'The webhook\'s name.' }),
    enabled: Type.Boolean({ description: 'The effective `discord.<name>.enabled` setting.' }),
    available: Type.Boolean({ description: 'Enabled, with its webhook URL and `site.publicUrl` set: messages are sent.' }),
    missing: Type.Array(Type.Union([Type.Literal('webhookUrl'), Type.Literal('publicUrl')])),
    counts: Type.Object({
      pending: Type.Integer({ minimum: 0 }),
      sent: Type.Integer({ minimum: 0 }),
      failed: Type.Integer({ minimum: 0 }),
    }, { description: 'The webhook\'s messages by status.' }),
  })),
  failed: Type.Array(Type.Object({
    id: Type.String(),
    webhook: Type.String(),
    event: Type.String({ description: 'What the message was for.' }),
    subjectId: Type.String({ description: 'The content the message was about.' }),
    subjectTitle: Type.String({ description: 'The content\'s title as it is now.' }),
    attempts: Type.Integer({ minimum: 0 }),
    error: Type.String({ description: 'The reason code: `timeout`, `network`, `rate_limited`, `http_<status>`, `restored` (by a restore) or `unavailable` (the webhook was turned off).' }),
    updatedAt: Type.String({ format: 'date-time' }),
  }), { description: 'The latest messages given up, newest first, without their text.' }),
}, { description: 'Discord\'s status (DSC-5). Never the webhook URLs.' });

const TestResultSchema = Type.Object({
  sent: Type.Boolean(),
  error: Type.Union([Type.String(), Type.Null()], { description: 'The reason code when Discord did not take the message.' }),
}, { description: 'What the test message did (DSC-5).' });

/** For the app's `routes`. Their tag is `discord`, which the app describes in its API document. */
export function discordRoutes<Context extends DiscordContext>(context: Context, messages: DiscordMessages<Context>): RouteDefinition[] {
  const TestBodySchema = Type.Object({ webhook: Type.String({ enum: webhookNames(context) }) }, { additionalProperties: false });
  return [
    route({
      method: 'GET', url: '/api/admin/discord', auth: 'admin', writesData: false,
      operationId: 'getDiscordStatus', tag: 'discord',
      summary: 'Returns each Discord webhook\'s status and message counts, and the latest messages given up (DSC-5).',
      schema: { response: { 200: StatusSchema } },
      handler: async () => ({
        webhooks: webhookNames(context).map((webhook) => ({ ...discordStatus(context, webhook), counts: messageCounts(context.db, webhook) })),
        failed: failedMessages(context.db, FAILED_SHOWN).map(({ lastError, ...row }) => ({
          ...row, subjectTitle: messages.subjectTitle(context.db, row.subjectId), error: lastError,
        })),
      }),
    }),

    route({
      method: 'POST', url: '/api/admin/discord/test', auth: 'admin', writesData: false, rateLimit: 'adminUploads',
      operationId: 'sendDiscordTest', tag: 'discord',
      summary: 'Sends a test message to one Discord webhook now; 409 discord_unavailable while it is not available (DSC-5).',
      schema: { body: TestBodySchema, response: { 200: TestResultSchema } },
      handler: async (request) => {
        const { webhook } = request.body;
        setAudit(request, { targetType: 'discord', targetId: webhook });
        const url = context.discordWebhooks[webhook];
        const { publicUrl } = context.config;
        if (!discordStatus(context, webhook).available || !url || !publicUrl) {
          throw new HttpError(409, 'discord_unavailable', `Discord (${webhook}) is not available: turn it on and set its webhook URL and site.publicUrl.`);
        }
        const result = await new DiscordClient(url, context.config.discord.timeoutSeconds)
          .send(testPayload(webhook, { publicUrl, title: messages.siteTitle(context) }));
        setAudit(request, { details: { sent: result.ok, ...(result.ok ? {} : { error: result.reason }) } });
        return { sent: result.ok, error: result.ok ? null : result.reason };
      },
    }),
  ];
}
