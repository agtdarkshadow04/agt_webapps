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
const RANKED = {
  questionsPerRun: Type.Integer({ minimum: 3, maximum: 50 }),
  secondsPerQuestion: Type.Integer({ minimum: 5, maximum: 120 }),
  ratingRuns: Type.Integer({ minimum: 1, maximum: 50 }),
  cooldownDays: Type.Integer({ minimum: 0, maximum: 365 }),
  boardSize: Type.Integer({ minimum: 3, maximum: 100 }),
  hallOfFameSize: Type.Integer({ minimum: 1, maximum: 20 }),
};
const LongLength = Type.Integer({ minimum: 2, maximum: 500 });

/** Every key is optional, and an unknown one stops the start. */
const ConfigFileSchema = Type.Object({
  ...CORE_SECTIONS,
  rateLimits: section({ ...CORE_SECTIONS.rateLimits.properties, quizChecks: CORE_SECTIONS.rateLimits.properties.login }),
  iam: iamSection(MEMBER_ROLES),
  quiz: section({ shortLength: Type.Optional(ShortLength), longLength: Type.Optional(LongLength) }),
  daily: section({ enabled: Type.Optional(Type.Boolean()), questionCount: Type.Optional(DailyCount) }),
  ranked: section({
    enabled: Type.Optional(Type.Boolean()),
    questionsPerRun: Type.Optional(RANKED.questionsPerRun),
    secondsPerQuestion: Type.Optional(RANKED.secondsPerQuestion),
    ratingRuns: Type.Optional(RANKED.ratingRuns),
    cooldownDays: Type.Optional(RANKED.cooldownDays),
    boardSize: Type.Optional(RANKED.boardSize),
    hallOfFameSize: Type.Optional(RANKED.hallOfFameSize),
  }),
}, { additionalProperties: false });

type ConfigFile = Static<typeof ConfigFileSchema>;

/** What the Admin can change in the dashboard while `config.yaml` does not set it. `config.example.yaml` lists them all. */
export const EDITABLE_SETTINGS = {
  ...siteSettings(APP_TITLE),
  'quiz.shortLength': { schema: ShortLength, default: 10, description: 'Questions in a short quiz.' },
  'quiz.longLength': { schema: LongLength, default: 30, description: 'Questions in a long quiz. It is only offered while it has more than a short one.' },
  'daily.enabled': { schema: Type.Boolean(), default: true, description: 'Offers the Daily Challenge: the same questions for everyone each day, in UTC.' },
  'daily.questionCount': { schema: DailyCount, default: 5, description: 'Questions in the Daily Challenge, 3 to 20.' },
  'ranked.enabled': { schema: Type.Boolean(), default: false, description: 'Lets members play ranked runs, and shows the ranked board to everyone.' },
  'ranked.questionsPerRun': { schema: RANKED.questionsPerRun, default: 10, description: 'Questions in a ranked run, 3 to 50.' },
  'ranked.secondsPerQuestion': { schema: RANKED.secondsPerQuestion, default: 20, description: 'Seconds to choose an answer, 5 to 120. Typing a number gets half as much again, and other answers twice as much.' },
  'ranked.ratingRuns': { schema: RANKED.ratingRuns, default: 10, description: 'How many of a member\'s latest runs make their rating, 1 to 50.' },
  'ranked.cooldownDays': { schema: RANKED.cooldownDays, default: 14, description: 'Days before a member can get the same ranked question again, 0 to 365.' },
  'ranked.boardSize': { schema: RANKED.boardSize, default: 20, description: 'Members on the ranked board, 3 to 100.' },
  'ranked.hallOfFameSize': { schema: RANKED.hallOfFameSize, default: 3, description: 'Places that the Hall of Fame keeps of each season, 1 to 20.' },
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
