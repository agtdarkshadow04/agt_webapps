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
import { discordSection, discordSettings, resolveDiscord } from '@agt/discord/server/config';
import type { DiscordConfig } from '@agt/discord/server/config';
import { MEMBER_ROLES } from '../src/lib/api';

/** The package name: the app's variables, cookies and files are named after it. */
export const APP_NAME = 'agt-htf-operations-log';
export const APP_TITLE = 'HTF Operations Log';
/** No two apps have the same port: the root README lists them. */
export const DEFAULT_PORT = 8083;
/** The Discord webhook, and what it posts. */
export const DISCORD_WEBHOOKS = { announce: 'announcements of newly published logs' };

const Address = Type.String({ pattern: '^https?://', maxLength: 2000 });
const MaintainerName = Type.String({ maxLength: 100 });

/** Every key is optional, and an unknown one stops the start. */
const ConfigFileSchema = Type.Object({
  ...CORE_SECTIONS,
  site: section({
    ...CORE_SECTIONS.site.properties,
    historyAppUrl: Type.Optional(Address), htfUrl: Type.Optional(Address), maintainerName: Type.Optional(MaintainerName), maintainerUrl: Type.Optional(Address),
  }),
  iam: iamSection(MEMBER_ROLES),
  discord: discordSection(DISCORD_WEBHOOKS),
}, { additionalProperties: false });

type ConfigFile = Static<typeof ConfigFileSchema>;

/** What the Admin can change in the dashboard while `config.yaml` does not set it. `config.example.yaml` lists them all. */
export const EDITABLE_SETTINGS = {
  ...siteSettings(APP_TITLE),
  'site.historyAppUrl': { schema: Address, default: 'https://history.nms-agt.com', description: 'The AGT History App, linked from the header and every log.' },
  'site.htfUrl': { schema: Address, default: 'https://www.nms-htf.com', description: 'The website of the HTF, linked from the footer.' },
  'site.maintainerName': { schema: MaintainerName, default: 'HTF Internal Records Division', description: 'Who maintains the archive, shown in the footer as "Maintained by …". Empty hides it.' },
  'site.maintainerUrl': { schema: Address, default: 'https://www.nms-htf.com/about/divisions/internal-records', description: 'Where that credit leads.' },
  ...IMAGE_SETTINGS,
  ...BACKUP_SETTINGS,
  ...SESSION_SETTINGS,
  ...iamSettings(APP_NAME),
  ...discordSettings(APP_NAME, DISCORD_WEBHOOKS),
  ...LOG_SETTINGS,
} satisfies Record<string, SettingDefinition>;

export interface ResolvedConfig extends CoreConfig<ConfigFile> { iam: IamConfig; discord: DiscordConfig }

export const parseConfigText = (text: string): ConfigFile => parseConfig(ConfigFileSchema, text);

/** Without the file, everything has its default. Relative paths in it start at `baseDir`. */
export function loadConfig(filePath: string, env: NodeJS.ProcessEnv, baseDir = process.cwd()): ResolvedConfig {
  const rawText = readConfigText(filePath);
  const file = rawText === null ? {} : parseConfigText(rawText);
  return {
    ...resolveCoreConfig(file, rawText, filePath, { app: APP_NAME, port: DEFAULT_PORT, envHost: env.AGT_HTF_OPERATIONS_LOG_SERVER_HOST, baseDir }),
    iam: resolveIam(file.iam, 'Traveller'),
    discord: resolveDiscord(file.discord),
  };
}
