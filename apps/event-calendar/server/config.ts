/** `config.yaml` and the settings of the dashboard: the core's and the libraries' sections, and the app's own. */
import { Type } from '@sinclair/typebox';
import type { Static } from '@sinclair/typebox';
import { iamSection, iamSettings, resolveIam } from '@agt/agt-sign-in/server/config';
import type { IamConfig } from '@agt/agt-sign-in/server/config';
import {
  BACKUP_SETTINGS, CORE_SECTIONS, IMAGE_SETTINGS, HttpUrl, LOG_SETTINGS, SESSION_SETTINGS, parseConfig, readConfigText, resolveCoreConfig, section, siteSettings,
} from '@agt/core/server/config';
import type { CoreConfig } from '@agt/core/server/config';
import type { SettingDefinition } from '@agt/core/server/settings';
import { MEMBER_ROLES } from '../src/lib/api';

/** The package name: the app's variables, cookies and files are named after it. */
export const APP_NAME = 'agt-event-calendar';
export const APP_TITLE = 'AGT Event Calendar';
/** No two apps have the same port: the root README lists them. */
export const DEFAULT_PORT = 8080;

const SubmissionsMax = Type.Integer({ minimum: 1, maximum: 10_000 });
const SubmissionsWindow = Type.Integer({ minimum: 1, maximum: 1440 });

/** Every key is optional, and an unknown one stops the start. */
const ConfigFileSchema = Type.Object({
  ...CORE_SECTIONS,
  site: section({ ...CORE_SECTIONS.site.properties, glyphToolUrl: Type.Optional(HttpUrl) }),
  iam: iamSection(MEMBER_ROLES),
  submissions: section({
    enabled: Type.Optional(Type.Boolean()),
    rateLimit: section({ max: Type.Optional(SubmissionsMax), windowMinutes: Type.Optional(SubmissionsWindow) }),
  }),
  altcha: section({
    cost: Type.Optional(Type.Integer({ minimum: 1000, maximum: 10_000_000 })),
    challengeTtlSeconds: Type.Optional(Type.Integer({ minimum: 30, maximum: 3600 })),
  }),
}, { additionalProperties: false });

type ConfigFile = Static<typeof ConfigFileSchema>;

/** What the Admin can change in the dashboard while `config.yaml` does not set it. `config.example.yaml` lists them all. */
export const EDITABLE_SETTINGS = {
  ...siteSettings(APP_TITLE),
  'site.glyphToolUrl': { schema: HttpUrl, default: 'https://glyph.nms-agt.com/', description: 'The glyph tool that an event\'s portal address opens in.' },
  'submissions.enabled': { schema: Type.Boolean(), default: true, description: 'Visitors and members submit events.' },
  'submissions.rateLimit.max': { schema: SubmissionsMax, default: 5, description: 'Events that one visitor address, or one member, may submit within the window.' },
  'submissions.rateLimit.windowMinutes': { schema: SubmissionsWindow, default: 60, description: 'The window of the submission limit, in minutes.' },
  ...IMAGE_SETTINGS,
  ...BACKUP_SETTINGS,
  ...SESSION_SETTINGS,
  ...iamSettings(APP_NAME),
  ...LOG_SETTINGS,
} satisfies Record<string, SettingDefinition>;

export interface ResolvedConfig extends CoreConfig<ConfigFile> {
  iam: IamConfig;
  /** The captcha of visitors who submit an event: how much work it is, and how long it can be solved. */
  altcha: { cost: number; challengeTtlSeconds: number };
}

export const parseConfigText = (text: string): ConfigFile => parseConfig(ConfigFileSchema, text);

/** Without the file, everything has its default. Relative paths in it start at `baseDir`. */
export function loadConfig(filePath: string, env: NodeJS.ProcessEnv, baseDir = process.cwd()): ResolvedConfig {
  const rawText = readConfigText(filePath);
  const file = rawText === null ? {} : parseConfigText(rawText);
  return {
    ...resolveCoreConfig(file, rawText, filePath, { app: APP_NAME, port: DEFAULT_PORT, envHost: env.AGT_EVENT_CALENDAR_SERVER_HOST, baseDir }),
    iam: resolveIam(file.iam, 'Editor'),
    altcha: { cost: file.altcha?.cost ?? 5000, challengeTtlSeconds: file.altcha?.challengeTtlSeconds ?? 600 },
  };
}
