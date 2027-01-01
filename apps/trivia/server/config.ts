/** `config.yaml` and the settings of the dashboard: the core's and the libraries' sections, and the app's own. */
import { Type } from '@sinclair/typebox';
import type { Static } from '@sinclair/typebox';
import { iamSection, iamSettings, resolveIam } from '@agt/agt-sign-in/server/config';
import type { IamConfig } from '@agt/agt-sign-in/server/config';
import {
  BACKUP_SETTINGS, CORE_SECTIONS, IMAGE_SETTINGS, LOG_SETTINGS, SESSION_SETTINGS, parseConfig, readConfigText, resolveCoreConfig,
  section, siteSettings,
} from '@agt/core/server/config';
import type { CoreConfig } from '@agt/core/server/config';
import type { SettingDefinition } from '@agt/core/server/settings';
import { MEMBER_ROLES } from '../src/lib/api';

/** The package name: the app's variables, cookies and files are named after it. */
export const APP_NAME = 'agt-trivia';
export const APP_TITLE = 'AGT Galactic Trivia';
/** No two apps have the same port: the root README lists them. */
export const DEFAULT_PORT = 8082;

const ShortLength = Type.Integer({ minimum: 1, maximum: 100 });
const DailyCount = Type.Integer({ minimum: 3, maximum: 20 });
const LongLength = Type.Integer({ minimum: 2, maximum: 500 });

/** Every key is optional, and an unknown one stops the start. */
const ConfigFileSchema = Type.Object({
  ...CORE_SECTIONS,
  rateLimits: section({ ...CORE_SECTIONS.rateLimits.properties, quizChecks: CORE_SECTIONS.rateLimits.properties.login }),
  iam: iamSection(MEMBER_ROLES),
  quiz: section({ shortLength: Type.Optional(ShortLength), longLength: Type.Optional(LongLength) }),
  daily: section({ enabled: Type.Optional(Type.Boolean()), questionCount: Type.Optional(DailyCount) }),
}, { additionalProperties: false });

type ConfigFile = Static<typeof ConfigFileSchema>;

/** What the Admin can change in the dashboard while `config.yaml` does not set it. `config.example.yaml` lists them all. */
export const EDITABLE_SETTINGS = {
  ...siteSettings(APP_TITLE),
  'quiz.shortLength': { schema: ShortLength, default: 10, description: 'Questions in a short quiz.' },
  'quiz.longLength': { schema: LongLength, default: 30, description: 'Questions in a long quiz. It is only offered while it has more than a short one.' },
  'daily.enabled': { schema: Type.Boolean(), default: true, description: 'Offers the Daily Challenge: the same questions for everyone each day, in UTC.' },
  'daily.questionCount': { schema: DailyCount, default: 5, description: 'Questions in the Daily Challenge, 3 to 20.' },
  ...IMAGE_SETTINGS,
  ...BACKUP_SETTINGS,
  ...SESSION_SETTINGS,
  ...iamSettings(APP_NAME),
  ...LOG_SETTINGS,
} satisfies Record<string, SettingDefinition>;

export interface ResolvedConfig extends CoreConfig<ConfigFile> {
  iam: IamConfig;
  /** How many answers one address may have checked within a time. */
  quizChecks: { max: number; windowMinutes: number };
}

export const parseConfigText = (text: string): ConfigFile => parseConfig(ConfigFileSchema, text);

/** Without the file, everything has its default. Relative paths in it start at `baseDir`. */
export function loadConfig(filePath: string, env: NodeJS.ProcessEnv, baseDir = process.cwd()): ResolvedConfig {
  const rawText = readConfigText(filePath);
  const file = rawText === null ? {} : parseConfigText(rawText);
  return {
    ...resolveCoreConfig(file, rawText, filePath, { app: APP_NAME, port: DEFAULT_PORT, envHost: env.AGT_TRIVIA_SERVER_HOST, baseDir }),
    iam: resolveIam(file.iam, 'Player'),
    quizChecks: { max: 600, windowMinutes: 15, ...file.rateLimits?.quizChecks },
  };
}
