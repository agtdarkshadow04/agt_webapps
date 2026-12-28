/** `config.yaml` and the settings of the dashboard: the core's and the libraries' sections, and the app's own. */
import { Type } from '@sinclair/typebox';
import type { Static } from '@sinclair/typebox';
import { iamSection, iamSettings, resolveIam } from '@agt/agt-sign-in/server/config';
import type { IamConfig } from '@agt/agt-sign-in/server/config';
import {
  BACKUP_SETTINGS, CORE_SECTIONS, IMAGE_SETTINGS, LOG_SETTINGS, SESSION_SETTINGS, parseConfig, readConfigText, resolveCoreConfig, section, siteSettings,
} from '@agt/core/server/config';
import type { CoreConfig } from '@agt/core/server/config';
import type { SettingDefinition } from '@agt/core/server/settings';
import type { SecurityLevel } from '@agt/core/lib/members';
import { MEMBER_ROLES } from '../src/lib/api';

/** The package name: the app's variables, cookies and files are named after it. */
export const APP_NAME = 'agt-knowledge-base';
export const APP_TITLE = 'AGT Knowledge Base';
/** No two apps have the same port: the root README lists them. */
export const DEFAULT_PORT = 8081;

const Subtitle = Type.String({ minLength: 1, maxLength: 240, pattern: '\\S' });
const Level = Type.Unsafe<SecurityLevel>(Type.Integer({ minimum: 0, maximum: 5 }));

/** Every key is optional, and an unknown one stops the start. */
const ConfigFileSchema = Type.Object({
  ...CORE_SECTIONS,
  site: section({ ...CORE_SECTIONS.site.properties, subtitle: Type.Optional(Subtitle) }),
  articles: section({ defaultLevel: Type.Optional(Level) }),
  access: section({ allowPublicBrowsing: Type.Optional(Type.Boolean()) }),
  iam: iamSection(MEMBER_ROLES),
}, { additionalProperties: false });

type ConfigFile = Static<typeof ConfigFileSchema>;

/** What the Admin can change in the dashboard while `config.yaml` does not set it. `config.example.yaml` lists them all. */
export const EDITABLE_SETTINGS = {
  ...siteSettings(APP_TITLE),
  'site.subtitle': { schema: Subtitle, default: 'Field-tested guides, community procedures, and traveller intelligence.', description: 'Text under the title of the front page.' },
  'access.allowPublicBrowsing': { schema: Type.Boolean(), default: true, description: 'Visitors who are not signed in read the articles of security level 0.' },
  'articles.defaultLevel': { schema: Level, default: 1 as SecurityLevel, description: 'Security level a new article starts with (0–5), or its writer\'s own if that is lower.' },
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
    ...resolveCoreConfig(file, rawText, filePath, { app: APP_NAME, port: DEFAULT_PORT, envHost: env.AGT_KNOWLEDGE_BASE_SERVER_HOST, baseDir }),
    iam: resolveIam(file.iam, 'Editor'),
  };
}
