/**
 * Discord's part of an app's `config.yaml`, settings and secrets (DSC-1). An app names its webhooks once, each with what
 * it posts, and passes that list to the functions here.
 */
import { Type } from '@sinclair/typebox';
import type { TObject, TOptional, TBoolean } from '@sinclair/typebox';
import { isLoopbackHost, section } from '@agt/core/server/config';
import type { CoreConfig } from '@agt/core/server/config';
import type { CoreContext } from '@agt/core/server/context';
import { webhookVariable } from '../lib/discord';

/**
 * An app's webhooks: a short lowercase name, and what the webhook posts, for the description of its switch, such as
 * `announcements of new articles`.
 */
export type DiscordWebhooks<Name extends string = string> = Readonly<Record<Name, string>>;

const namesOf = <Name extends string>(webhooks: DiscordWebhooks<Name>) => Object.keys(webhooks) as Name[];

/** The `discord` section of `config.yaml`. */
export function discordSection<Name extends string>(webhooks: DiscordWebhooks<Name>) {
  const webhook = Type.Optional(Type.Object({ enabled: Type.Optional(Type.Boolean()) }, { additionalProperties: false }));
  // The names are known only when the app is built, so TypeBox cannot infer the type of each.
  const switches = Object.fromEntries(namesOf(webhooks).map((name) => [name, webhook])) as
    Record<Name, TOptional<TObject<{ enabled: TOptional<TBoolean> }>>>;
  return section({ ...switches, timeoutSeconds: Type.Optional(Type.Integer({ minimum: 1, maximum: 30 })) });
}

/** The switch of each webhook in the dashboard's Settings tab, off by default. */
export const discordSettings = <Name extends string>(app: string, webhooks: DiscordWebhooks<Name>) =>
  Object.fromEntries(namesOf(webhooks).map((name) => [`discord.${name}.enabled`, {
    schema: Type.Boolean(), default: false,
    description: `Discord: ${webhooks[name]} (DSC-1). Needs ${webhookVariable(app, name)} and site.publicUrl.`,
  }])) as Record<`discord.${Name}.enabled`, { schema: TBoolean; default: boolean; description: string }>;

/** The resolved `discord` section; the switches are dashboard settings, the URLs secrets. */
export interface DiscordConfig { timeoutSeconds: number }

export const resolveDiscord = (file: Partial<DiscordConfig> | undefined): DiscordConfig => ({ timeoutSeconds: file?.timeoutSeconds ?? 10 });

/** What Discord needs in an app's context. */
export interface DiscordContext extends CoreContext {
  config: CoreConfig & { discord: DiscordConfig };
  /** The URL of every webhook of the app, or null (DSC-1, SEC-8). Never logged, stored, backed up or returned. */
  discordWebhooks: Readonly<Record<string, string | null>>;
}

const WEBHOOK_PATH = /^\/api\/webhooks\/\d{1,30}\/[A-Za-z0-9_-]{1,200}$/;
const DISCORD_HOSTS = new Set(['discord.com', 'discordapp.com']);

/**
 * The webhook URL an app accepts (DSC-1): `https://discord.com/api/webhooks/<id>/<token>` or the same on
 * `discordapp.com`, with no credentials, port, query or fragment; `http://` only to a loopback host, for the tests.
 */
export function checkDiscordWebhookUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  const discord = url.protocol === 'https:' && DISCORD_HOSTS.has(url.hostname.toLowerCase()) && url.port === '';
  const loopback = url.protocol === 'http:' && isLoopbackHost(url.hostname);
  return (discord || loopback) && !url.username && !url.password && !url.search && !url.hash
    && !value.includes('?') && !value.includes('#') && WEBHOOK_PATH.test(url.pathname);
}

/**
 * For the app's `ownContext`. An empty variable means "not set"; any other value that is not a webhook URL refuses
 * startup with one line naming the variable, never its value (SRV-8).
 */
export function readDiscordWebhooks<Name extends string>(app: string, webhooks: DiscordWebhooks<Name>, env: NodeJS.ProcessEnv): Record<Name, string | null> {
  return Object.fromEntries(namesOf(webhooks).map((name) => {
    const variable = webhookVariable(app, name);
    const value = env[variable]?.trim() || null;
    if (value !== null && !checkDiscordWebhookUrl(value)) {
      throw new Error(`${variable} is not a Discord webhook URL (https://discord.com/api/webhooks/<id>/<token>).`);
    }
    return [name, value];
  })) as Record<Name, string | null>;
}
