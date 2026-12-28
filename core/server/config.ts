/**
 * `config.yaml` (AGT web app spec §6): the sections every app has, and reading, checking and resolving the file. An
 * app puts these sections next to its own in one schema, so an unknown key is an error in every app.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Type } from '@sinclair/typebox';
import type { Static, TObject, TProperties } from '@sinclair/typebox';
import { Value } from '@sinclair/typebox/value';
import { parseDocument } from 'yaml';
import { MAX_IMAGE_BYTES } from '../lib/uploads';

export const HttpUrl = Type.String({ pattern: '^https?://', maxLength: 2000 });
const PositiveInt = (maximum: number) => Type.Integer({ minimum: 1, maximum });
const SiteTitle = Type.String({ minLength: 1, maxLength: 100 });
/** Log retention limits (LOG-16). The audit minimum of 30 days is deliberate. */
const LOG_LIMITS = {
  serverRetentionDays: Type.Integer({ minimum: 1, maximum: 3650 }),
  serverMaxEntries: Type.Integer({ minimum: 1000, maximum: 10_000_000 }),
  auditRetentionDays: Type.Integer({ minimum: 30, maximum: 3650 }),
  auditMaxEntries: Type.Integer({ minimum: 10_000, maximum: 10_000_000 }),
};
const BACKUP_LIMITS = {
  maxZipBytes: Type.Integer({ minimum: 1024, maximum: 2 * 1024 ** 3 }),
  maxUncompressedBytes: Type.Integer({ minimum: 1024, maximum: 8 * 1024 ** 3 }),
  maxEntries: Type.Integer({ minimum: 1, maximum: 100_000 }),
};
/** Remember me (MEM-11): 1–90 days. */
const RememberMeDays = Type.Integer({ minimum: 1, maximum: 90 });
/** The largest image an upload may be (SEC-9). */
const MaxImageBytes = Type.Integer({ minimum: 1024, maximum: MAX_IMAGE_BYTES });
const RateLimit = Type.Object({
  max: Type.Optional(PositiveInt(10_000)),
  windowMinutes: Type.Optional(PositiveInt(1440)),
}, { additionalProperties: false });

/** One section of the file: every key is optional, and an unknown one is an error. */
export const section = <T extends TProperties>(properties: T) => Type.Optional(Type.Object(properties, { additionalProperties: false }));

/** The sections every app has. Spread them into the app's own schema. */
export const CORE_SECTIONS = {
  server: section({
    host: Type.Optional(Type.String({ minLength: 1 })),
    port: Type.Optional(Type.Integer({ minimum: 1, maximum: 65535 })),
    trustProxy: Type.Optional(Type.Union([Type.Boolean(), Type.String({ minLength: 1 }), Type.Array(Type.String({ minLength: 1 }))])),
    logLevel: Type.Optional(Type.Union(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'].map((level) => Type.Literal(level)))),
  }),
  storage: section({
    dataDir: Type.Optional(Type.String({ minLength: 1 })),
    databaseFile: Type.Optional(Type.String({ minLength: 1 })),
    uploadsDir: Type.Optional(Type.String({ minLength: 1 })),
    backupsDir: Type.Optional(Type.String({ minLength: 1 })),
    logDatabaseFile: Type.Optional(Type.String({ minLength: 1 })),
  }),
  session: section({
    ttlHours: Type.Optional(PositiveInt(24 * 90)),
    secureCookie: Type.Optional(Type.Union([Type.Boolean(), Type.Literal('auto')])),
    rememberMe: Type.Optional(Type.Boolean()),
    rememberMeDays: Type.Optional(RememberMeDays),
  }),
  rateLimits: section({
    login: Type.Optional(RateLimit),
    setup: Type.Optional(RateLimit),
    adminUploads: Type.Optional(RateLimit),
    memberUploads: Type.Optional(RateLimit),
  }),
  site: section({
    title: Type.Optional(SiteTitle),
    supportUrl: Type.Optional(HttpUrl),
    publicUrl: Type.Optional(Type.String({ pattern: '^https?://[^/?#]+(/[^?#]*)?$', maxLength: 2000 })),
  }),
  uploads: section({
    maxImageBytes: Type.Optional(MaxImageBytes),
    membersManage: Type.Optional(Type.Boolean()),
  }),
  backup: section({
    maxZipBytes: Type.Optional(BACKUP_LIMITS.maxZipBytes),
    maxUncompressedBytes: Type.Optional(BACKUP_LIMITS.maxUncompressedBytes),
    maxEntries: Type.Optional(BACKUP_LIMITS.maxEntries),
  }),
  logs: section({
    serverRetentionDays: Type.Optional(LOG_LIMITS.serverRetentionDays),
    serverMaxEntries: Type.Optional(LOG_LIMITS.serverMaxEntries),
    auditRetentionDays: Type.Optional(LOG_LIMITS.auditRetentionDays),
    auditMaxEntries: Type.Optional(LOG_LIMITS.auditMaxEntries),
  }),
};

const CoreFileSchema = Type.Object(CORE_SECTIONS, { additionalProperties: false });
export type CoreConfigFile = Static<typeof CoreFileSchema>;

/** The dashboard settings every app has (CFG-6), in groups an app spreads into its own list in the order it shows them. */
export const siteSettings = (title: string) => ({
  'site.title': { schema: SiteTitle, default: title, description: 'Site title shown in the browser tab.' },
  'site.supportUrl': { schema: HttpUrl, default: 'https://www.nms-agt.com/support', description: 'Bug report / support link in the footer.' },
});
export const BACKUP_SETTINGS = {
  'backup.maxZipBytes': { schema: BACKUP_LIMITS.maxZipBytes, default: 200 * 1024 ** 2, description: 'Maximum size of a backup ZIP upload in bytes.' },
  'backup.maxUncompressedBytes': { schema: BACKUP_LIMITS.maxUncompressedBytes, default: 1024 ** 3, description: 'Maximum total uncompressed size of a backup ZIP in bytes.' },
  'backup.maxEntries': { schema: BACKUP_LIMITS.maxEntries, default: 10_000, description: 'Maximum number of entries in a backup ZIP.' },
};
export const SESSION_SETTINGS = {
  'session.rememberMe': { schema: Type.Boolean(), default: false, description: 'Remember me: members may choose to stay signed in on a device (MEM-11).' },
  'session.rememberMeDays': { schema: RememberMeDays, default: 30, description: 'Days a remembered member session lasts after its last use (1–90).' },
};
/** For an app with images. */
export const IMAGE_SETTINGS = {
  'uploads.maxImageBytes': { schema: MaxImageBytes, default: MAX_IMAGE_BYTES, description: 'Largest image a member may upload, in bytes (at most 10 MB).' },
  'uploads.membersManage': { schema: Type.Boolean(), default: true, description: 'Members manage their own images on a My images page (UPL-5).' },
};
export const LOG_SETTINGS = {
  'logs.serverRetentionDays': { schema: LOG_LIMITS.serverRetentionDays, default: 30, description: 'Days server log entries are kept (1–3650).' },
  'logs.serverMaxEntries': { schema: LOG_LIMITS.serverMaxEntries, default: 100_000, description: 'Maximum number of server log entries; the oldest are deleted first.' },
  'logs.auditRetentionDays': { schema: LOG_LIMITS.auditRetentionDays, default: 365, description: 'Days audit log entries are kept (at least 30).' },
  'logs.auditMaxEntries': { schema: LOG_LIMITS.auditMaxEntries, default: 1_000_000, description: 'Maximum number of audit log entries; failed and denied attempts are deleted first.' },
};

/** The resolved values of the shared sections. An app adds its own. */
export interface CoreConfig<File extends CoreConfigFile = CoreConfigFile> {
  /** The app's package name, e.g. `agt-example`. Its cookies, variables and files are named after it (NAME-2). */
  app: string;
  /** The parsed file, used to know which keys the operator defined. */
  file: File;
  /** Raw text of the config file exactly as mounted, or null when absent. */
  rawText: string | null;
  filePath: string;
  host: string;
  port: number;
  trustProxy: boolean | string | string[];
  logLevel: string;
  dataDir: string;
  databaseFile: string;
  uploadsDir: string;
  backupsDir: string;
  /** The log store (server log and audit log), never part of a backup. */
  logDatabaseFile: string;
  /** `site.publicUrl` without a trailing slash, or null when unset (CFG-5: config file only). */
  publicUrl: string | null;
  sessionTtlHours: number;
  secureCookie: boolean | 'auto';
  rateLimits: Record<'login' | 'setup' | 'adminUploads' | 'memberUploads', { max: number; windowMinutes: number }>;
}

export class ConfigError extends Error {}

/** An environment variable of the app (CFG-2), e.g. `AGT_EXAMPLE_SETUP_PASSWORD`. */
export const envName = (app: string, name: string): string => `${app.replaceAll('-', '_').toUpperCase()}_${name}`;

/** A cookie of the app (NAME-2), e.g. `agt_example_session`. */
export const cookieName = (app: string, name: string): string => `${app.replaceAll('-', '_')}_${name}`;

/** True for `localhost`, `127.0.0.0/8` and `::1` (IAM-2). */
export function isLoopbackHost(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  return host === 'localhost' || host === '::1' || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host);
}

/** Reads a dotted key such as `site.title` from the parsed file. */
export function getFileValue(file: object, key: string): unknown {
  let value: unknown = file;
  for (const part of key.split('.')) {
    if (value === null || typeof value !== 'object' || !(part in value)) return undefined;
    value = (value as Record<string, unknown>)[part];
  }
  return value;
}

/** Parses the text of `config.yaml` and checks it against the app's schema (CFG-3). */
export function parseConfig<T extends TObject>(schema: T, text: string): Static<T> {
  const document = parseDocument(text, { uniqueKeys: true });
  if (document.errors.length > 0) {
    throw new ConfigError(`config.yaml is not valid YAML: ${document.errors[0].message}`);
  }
  const data = document.toJS() ?? {};
  if (typeof data !== 'object' || Array.isArray(data)) {
    throw new ConfigError('config.yaml must contain a mapping of keys at the top level.');
  }
  const errors = [...Value.Errors(schema, data)];
  if (errors.length > 0) {
    const messages = errors.slice(0, 5).map((error) => {
      const key = error.path.replace(/^\//, '').replaceAll('/', '.') || '(root)';
      return `${key}: ${error.message}`;
    });
    throw new ConfigError(`Invalid config.yaml: ${messages.join('; ')}`);
  }
  return data as Static<T>;
}

/** The text of the config file, or null when it does not exist, which means "all defaults". */
export function readConfigText(filePath: string): string | null {
  try {
    return readFileSync(filePath, 'utf8');
  } catch (error: unknown) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw new ConfigError(`Unable to read ${filePath}: ${(error as Error).message}`);
  }
}

/** The listen address when nothing sets one (SEC-4). */
export const DEFAULT_HOST = '127.0.0.1';

export interface CoreDefaults {
  /** The app's package name; its database file is named after it. */
  app: string;
  port: number;
  /** The listen address from the app's `…_SERVER_HOST` variable, which its Dockerfile sets. */
  envHost: string | undefined;
  /** Relative storage paths resolve against this directory. */
  baseDir: string;
}

/** The shared sections with their defaults applied. */
export function resolveCoreConfig<File extends CoreConfigFile>(
  file: File, rawText: string | null, filePath: string, defaults: CoreDefaults,
): CoreConfig<File> {
  const dataDir = path.resolve(defaults.baseDir, file.storage?.dataDir ?? 'data');
  const inData = (value: string | undefined, fallback: string) => path.resolve(dataDir, value ?? fallback);
  const rate = (value: { max?: number; windowMinutes?: number } | undefined, max: number, windowMinutes: number) => ({
    max: value?.max ?? max,
    windowMinutes: value?.windowMinutes ?? windowMinutes,
  });
  return {
    app: defaults.app,
    file,
    rawText,
    filePath,
    // config.yaml > the environment > loopback only (CFG-2).
    host: file.server?.host ?? (defaults.envHost?.trim() || DEFAULT_HOST),
    port: file.server?.port ?? defaults.port,
    trustProxy: file.server?.trustProxy ?? false,
    logLevel: file.server?.logLevel ?? 'info',
    dataDir,
    databaseFile: inData(file.storage?.databaseFile, `${defaults.app}.sqlite`),
    uploadsDir: inData(file.storage?.uploadsDir, 'uploads'),
    backupsDir: inData(file.storage?.backupsDir, 'backups'),
    logDatabaseFile: inData(file.storage?.logDatabaseFile, 'logs.sqlite'),
    publicUrl: file.site?.publicUrl?.replace(/\/+$/, '') ?? null,
    sessionTtlHours: file.session?.ttlHours ?? 12,
    secureCookie: file.session?.secureCookie ?? 'auto',
    rateLimits: {
      login: rate(file.rateLimits?.login, 10, 15),
      setup: rate(file.rateLimits?.setup, 10, 15),
      adminUploads: rate(file.rateLimits?.adminUploads, 120, 15),
      memberUploads: rate(file.rateLimits?.memberUploads, 60, 15),
    },
  };
}
