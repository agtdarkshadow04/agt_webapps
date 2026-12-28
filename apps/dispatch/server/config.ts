import { Type } from '@sinclair/typebox';
import type { Static } from '@sinclair/typebox';
import {
  BACKUP_SETTINGS, CORE_SECTIONS, ConfigError, LOG_SETTINGS, SESSION_SETTINGS, isLoopbackHost, parseConfig, readConfigText, resolveCoreConfig, section, siteSettings,
} from '@agt/core/server/config';
import type { CoreConfig } from '@agt/core/server/config';
import type { SettingDefinition } from '@agt/core/server/settings';
import { MEMBER_ROLES } from '../src/lib/api';
import type { MemberRole } from '@agt/core/lib/members';
import { MAX_IMAGE_BYTES } from '@agt/core/lib/uploads';

/** The news settings (plan §10). */
const NEWS_LIMITS = {
  frontPageDays: Type.Integer({ minimum: 1, maximum: 365 }),
  pageSize: Type.Integer({ minimum: 10, maximum: 100 }),
};
const MemberRoleSchema = Type.Union([Type.Literal('Reader'), Type.Literal('Reporter'), Type.Literal('Editor'), Type.Literal('Chief Editor')]) satisfies { anyOf: { const: (typeof MEMBER_ROLES)[number] }[] };
/** The largest image an upload may be (SEC-9): at most 10 MB. */
const MAX_IMAGE_BYTES_SCHEMA = Type.Integer({ minimum: 1024, maximum: MAX_IMAGE_BYTES });
/** `civilizations.syncIntervalHours` (FET-1): 0 means only when the Admin asks. */
const SYNC_INTERVAL_HOURS = Type.Integer({ minimum: 0, maximum: 168 });
/**
 * Schema of `config.yaml`. Every key is optional; unknown keys are rejected.
 * Keys listed in `EDITABLE_SETTINGS` can alternatively be set from the admin
 * dashboard, but only while the config file does not define them.
 */
export const ConfigFileSchema = Type.Object({
  ...CORE_SECTIONS,
  uploads: section({
    maxImageBytes: Type.Optional(MAX_IMAGE_BYTES_SCHEMA),
    membersManage: Type.Optional(Type.Boolean()),
  }),
  news: section({
    frontPageDays: Type.Optional(NEWS_LIMITS.frontPageDays),
    pageSize: Type.Optional(NEWS_LIMITS.pageSize),
  }),
  iam: section({
    enabled: Type.Optional(Type.Boolean()),
    baseUrl: Type.Optional(Type.String({ minLength: 1, maxLength: 2000 })),
    appId: Type.Optional(Type.String({ minLength: 1, maxLength: 200 })),
    timeoutSeconds: Type.Optional(Type.Integer({ minimum: 1, maximum: 60 })),
    defaultRole: Type.Optional(MemberRoleSchema),
    roleMap: Type.Optional(Type.Record(Type.String({ minLength: 1, maxLength: 200 }), MemberRoleSchema)),
  }),
  discord: section({
    announce: Type.Optional(Type.Object({ enabled: Type.Optional(Type.Boolean()) }, { additionalProperties: false })),
    staff: Type.Optional(Type.Object({ enabled: Type.Optional(Type.Boolean()) }, { additionalProperties: false })),
    timeoutSeconds: Type.Optional(Type.Integer({ minimum: 1, maximum: 30 })),
  }),
  // The civilization list's fetch (#11, plan §5.3, spec §10.10 FET-1).
  civilizations: section({
    sourceUrl: Type.Optional(Type.String({ maxLength: 2000 })),
    timeoutSeconds: Type.Optional(Type.Integer({ minimum: 1, maximum: 30 })),
    maxBytes: Type.Optional(Type.Integer({ minimum: 1024, maximum: 10_485_760 })),
    syncIntervalHours: Type.Optional(SYNC_INTERVAL_HOURS),
  }),
  // The embed (#12, plan §8, spec §10.11 EMB-2): the origins that may frame /embed; config file only.
  embed: section({
    allowedOrigins: Type.Optional(Type.Array(Type.String({ maxLength: 300 }), { maxItems: 100 })),
  }),
}, { additionalProperties: false });

export type ConfigFile = Static<typeof ConfigFileSchema>;

/** Settings that may be edited in the dashboard unless `config.yaml` defines them. */
export const EDITABLE_SETTINGS = {
  ...siteSettings('AGT Dispatch'),
  'news.frontPageDays': { schema: NEWS_LIMITS.frontPageDays, default: 60, description: 'Days GET /api/articles/front-page covers (1–365); the front page itself lists every article.' },
  'news.pageSize': { schema: NEWS_LIMITS.pageSize, default: 25, description: 'Articles per page of older articles and search results (10–100).' },
  'uploads.maxImageBytes': { schema: MAX_IMAGE_BYTES_SCHEMA, default: MAX_IMAGE_BYTES, description: 'Largest image a member may upload, in bytes (at most 10 MB).' },
  'uploads.membersManage': { schema: Type.Boolean(), default: true, description: 'Members manage their own images on a My images page (UPL-5).' },
  ...BACKUP_SETTINGS,
  ...SESSION_SETTINGS,
  'iam.enabled': { schema: Type.Boolean(), default: false, description: 'AGT sign-in: members sign in with their AGT account through AGT IAM. Needs iam.baseUrl, iam.appId and AGT_DISPATCH_IAM_API_KEY.' },
  'discord.announce.enabled': { schema: Type.Boolean(), default: false, description: 'Discord announcements of level-0 articles an Editor chose to announce (DSC-1). Needs AGT_DISPATCH_DISCORD_ANNOUNCE_WEBHOOK_URL and site.publicUrl.' },
  'discord.staff.enabled': { schema: Type.Boolean(), default: false, description: 'Discord notifications to Editors: submissions, proposed edits and deletion requests (DSC-1). Needs AGT_DISPATCH_DISCORD_STAFF_WEBHOOK_URL and site.publicUrl.' },
  'civilizations.syncIntervalHours': { schema: SYNC_INTERVAL_HOURS, default: 0, description: 'Hours between automatic syncs of the civilization list from civilizations.sourceUrl (0 = only when the Admin asks, else 1–168).' },
  ...LOG_SETTINGS,
} satisfies Record<string, SettingDefinition>;

export type SettingKey = keyof typeof EDITABLE_SETTINGS;

export interface ResolvedConfig extends CoreConfig<ConfigFile> {
  /** AGT sign-in (IAM-1); `iam.enabled` is a dashboard setting. */
  iam: {
    baseUrl: string | null;
    appId: string | null;
    timeoutSeconds: number;
    defaultRole: MemberRole;
    roleMap: Record<string, MemberRole>;
  };
  /** Discord (DSC-1); the switches are dashboard settings, the webhook URLs secrets in the environment. */
  discord: { timeoutSeconds: number };
  /** The civilization list's fetch (FET-1): `sourceUrl` is null when fetching is off. */
  civilizations: { sourceUrl: string | null; timeoutSeconds: number; maxBytes: number };
  /** The embed (EMB-2): the origins that may frame `/embed`, `['*']` for any, `[]` for none. */
  embed: { allowedOrigins: string[] };
}

/** The AGT civilization directory's CSV, the default `civilizations.sourceUrl` (FET-1, plan §5.3). */
export const DEFAULT_CIVILIZATIONS_URL = 'https://civ.nms-agt.com/civilizations.csv';

/** AGT's own sites, the default `embed.allowedOrigins` (plan §8): the wildcard does not match the bare domain. */
export const DEFAULT_EMBED_ORIGINS = ['https://nms-agt.com', 'https://*.nms-agt.com'];

/**
 * `embed.allowedOrigins` (EMB-2, CFG-3): each entry `https://host` or `https://host:port`, where the host may start
 * with `*.` for its subdomains; `http://` only for a loopback host; or the single entry `*`. Written as the browser
 * writes an origin (lower case, no path, no default port), since `frame-ancestors` compares them as written.
 */
export function checkEmbedOrigins(origins: string[]): string[] {
  if (origins.includes('*')) {
    if (origins.length !== 1) throw new ConfigError('Invalid config.yaml: embed.allowedOrigins may hold * only on its own.');
    return ['*'];
  }
  for (const origin of origins) {
    const invalid = () => new ConfigError(`Invalid config.yaml: embed.allowedOrigins entry ${JSON.stringify(origin)} is not an origin `
      + 'like https://example.org, https://*.example.org or https://example.org:8443 (http:// only for a loopback host).');
    // Only the characters a host and port may hold, so nothing else (a `;`, a quote, a space) reaches the CSP.
    const match = /^(https?):\/\/(\*\.)?([a-z0-9.-]+|\[[0-9a-f:.]+\])(:\d{1,5})?$/.exec(origin);
    if (!match) throw invalid();
    const [, scheme, wildcard = '', host, port = ''] = match;
    const hostAndPort = `${host}${port}`;
    // Each label 1–63 letters, digits or inner hyphens: no empty label, no leading or trailing dot or hyphen. A browser
    // never reports an origin like `https://example.org.`, so such an entry would match nothing without a word.
    if (!host.startsWith('[') && !host.split('.').every((label) => /^(?!-)[a-z0-9-]{1,63}(?<!-)$/.test(label))) throw invalid();
    // A wildcard needs a host with a dot: `https://*.com` would let every .com site frame the embed.
    if (wildcard && !host.includes('.')) throw invalid();
    let url: URL;
    try {
      url = new URL(`${scheme}://${wildcard ? 'x.' : ''}${hostAndPort}`);
    } catch {
      throw invalid();
    }
    if (url.username || url.password || url.origin !== `${scheme}://${wildcard ? 'x.' : ''}${hostAndPort}`) throw invalid();
    if (scheme === 'http' && (wildcard || !isLoopbackHost(url.hostname))) throw invalid();
  }
  return [...origins];
}

/**
 * `civilizations.sourceUrl` (FET-1, CFG-3): `https://`, or `http://` to a loopback host; no credentials or fragment, a
 * query allowed. An empty value turns fetching off (null).
 */
export function checkListSourceUrl(key: string, value: string): string | null {
  if (value === '') return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new ConfigError(`Invalid config.yaml: ${key} is not a URL.`);
  }
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && isLoopbackHost(url.hostname))) {
    throw new ConfigError(`Invalid config.yaml: ${key} must use https:// (http:// only for a loopback host).`);
  }
  if (url.username || url.password || url.hash || value.includes('#')) {
    throw new ConfigError(`Invalid config.yaml: ${key} must not contain credentials or a fragment.`);
  }
  return value;
}

/** `iam.baseUrl` (IAM-2, CFG-3): `https://`, or `http://` to a loopback host; no credentials, query or fragment. */
export function checkIamBaseUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new ConfigError('Invalid config.yaml: iam.baseUrl is not a URL.');
  }
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && isLoopbackHost(url.hostname))) {
    throw new ConfigError('Invalid config.yaml: iam.baseUrl must use https:// (http:// only for a loopback host).');
  }
  if (url.username || url.password || url.search || url.hash || value.includes('?') || value.includes('#')) {
    throw new ConfigError('Invalid config.yaml: iam.baseUrl must not contain credentials, a query or a fragment.');
  }
  return value;
}

export const parseConfigText = (text: string): ConfigFile => parseConfig(ConfigFileSchema, text);

/** The app's package name: its variables, cookies and files are named after it (NAME-2). */
export const APP_NAME = 'agt-dispatch';

/** The app's port in the spec's app registry (§2.1). */
export const DEFAULT_PORT = 8084;

export function resolveConfig(
  file: ConfigFile,
  rawText: string | null,
  filePath: string,
  baseDir = process.cwd(),
  env: NodeJS.ProcessEnv = process.env,
): ResolvedConfig {
  return {
    ...resolveCoreConfig(file, rawText, filePath, { app: APP_NAME, port: DEFAULT_PORT, envHost: env.AGT_DISPATCH_SERVER_HOST, baseDir }),
    iam: {
      baseUrl: file.iam?.baseUrl === undefined ? null : checkIamBaseUrl(file.iam.baseUrl),
      appId: file.iam?.appId ?? null,
      timeoutSeconds: file.iam?.timeoutSeconds ?? 10,
      defaultRole: file.iam?.defaultRole ?? 'Reader',
      roleMap: file.iam?.roleMap ?? {},
    },
    discord: { timeoutSeconds: file.discord?.timeoutSeconds ?? 10 },
    civilizations: {
      sourceUrl: checkListSourceUrl('civilizations.sourceUrl', file.civilizations?.sourceUrl ?? DEFAULT_CIVILIZATIONS_URL),
      timeoutSeconds: file.civilizations?.timeoutSeconds ?? 10,
      maxBytes: file.civilizations?.maxBytes ?? 1_048_576,
    },
    embed: { allowedOrigins: checkEmbedOrigins(file.embed?.allowedOrigins ?? DEFAULT_EMBED_ORIGINS) },
  };
}

/**
 * Loads and validates the config file. A missing file means "all defaults".
 * Relative storage paths resolve against the working directory.
 */
export function loadConfig(filePath: string, env: NodeJS.ProcessEnv): ResolvedConfig {
  const rawText = readConfigText(filePath);
  return resolveConfig(rawText === null ? {} : parseConfigText(rawText), rawText, filePath, process.cwd(), env);
}
