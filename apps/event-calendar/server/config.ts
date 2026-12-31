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

/** Every key is optional, and an unknown one stops the start. */
const ConfigFileSchema = Type.Object({
  ...CORE_SECTIONS,
  site: section({ ...CORE_SECTIONS.site.properties, glyphToolUrl: Type.Optional(HttpUrl) }),
  iam: iamSection(MEMBER_ROLES),
}, { additionalProperties: false });

type ConfigFile = Static<typeof ConfigFileSchema>;

/** What the Admin can change in the dashboard while `config.yaml` does not set it. `config.example.yaml` lists them all. */
export const EDITABLE_SETTINGS = {
  ...siteSettings(APP_TITLE),
  'site.glyphToolUrl': { schema: HttpUrl, default: 'https://glyph.nms-agt.com/', description: 'The glyph tool that an event\'s portal address opens in.' },
  ...IMAGE_SETTINGS,
  ...BACKUP_SETTINGS,
  ...SESSION_SETTINGS,
  ...iamSettings(APP_NAME),
  ...LOG_SETTINGS,
} satisfies Record<string, SettingDefinition>;

export interface ResolvedConfig extends CoreConfig<ConfigFile> { iam: IamConfig }

export const parseConfigText = (text: string): ConfigFile => parseConfig(ConfigFileSchema, text);

/** Without the file, everything has its default. Relative paths in it start at `baseDir`. */
export function loadConfig(filePath: string, env: NodeJS.ProcessEnv, baseDir = process.cwd()): ResolvedConfig {
  const rawText = readConfigText(filePath);
  const file = rawText === null ? {} : parseConfigText(rawText);
  return {
    ...resolveCoreConfig(file, rawText, filePath, { app: APP_NAME, port: DEFAULT_PORT, envHost: env.AGT_EVENT_CALENDAR_SERVER_HOST, baseDir }),
    iam: resolveIam(file.iam, 'Editor'),
  };
}
