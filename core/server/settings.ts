/** The dashboard settings and their precedence (CFG-6 to CFG-8): **config file > dashboard > default**. */
import type { TSchema } from '@sinclair/typebox';
import { Value } from '@sinclair/typebox/value';
import { getFileValue } from './config';
import { HttpError } from './http';
import type { RetentionLimits } from './logs';
import { getSettingRows } from './repository/settings';
import type { Db } from './sqlite';

export interface SettingDefinition {
  schema: TSchema;
  default: unknown;
  description: string;
}

export type SettingSource = 'config' | 'dashboard' | 'default';

export interface SettingState<Key extends string = string> {
  key: Key;
  value: unknown;
  source: SettingSource;
  locked: boolean;
  default: unknown;
  description: string;
}

/** What reading a setting needs of the app's context. */
export interface SettingsContext { config: { file: object }; db: Db }

/** Binds the settings functions to an app's own list of settings. */
export function defineSettings<Definitions extends Record<string, SettingDefinition>>(definitions: Definitions) {
  type Key = keyof Definitions & string;
  const keys = Object.keys(definitions) as Key[];

  const isDefinedInConfig = (context: SettingsContext, key: string): boolean => getFileValue(context.config.file, key) !== undefined;

  /** Effective settings: the config file always wins, then the dashboard value, then the default. */
  function settingStates(context: SettingsContext): SettingState<Key>[] {
    const stored = getSettingRows(context.db);
    return keys.map((key) => {
      const definition = definitions[key];
      const fromFile = getFileValue(context.config.file, key);
      if (fromFile !== undefined) {
        return { key, value: fromFile, source: 'config', locked: true, default: definition.default, description: definition.description };
      }
      const fromDb = stored.get(key);
      if (fromDb !== undefined && Value.Check(definition.schema, fromDb)) {
        return { key, value: fromDb, source: 'dashboard', locked: false, default: definition.default, description: definition.description };
      }
      return { key, value: definition.default, source: 'default', locked: false, default: definition.default, description: definition.description };
    });
  }

  function setting<K extends Key>(context: SettingsContext, key: K): Definitions[K]['default'] {
    return settingStates(context).find((state) => state.key === key)!.value as Definitions[K]['default'];
  }

  /**
   * A setting that must be readable even when the live database is unusable (a failed restore, BAK-11): falls back to
   * the config file, then the default.
   */
  function settingOrDefault<K extends Key>(context: SettingsContext, key: K): Definitions[K]['default'] {
    try {
      return setting(context, key);
    } catch {
      return (getFileValue(context.config.file, key) ?? definitions[key].default) as Definitions[K]['default'];
    }
  }

  /** Refuses a change of an unknown key, of a key `config.yaml` defines, or to an invalid value. `null` resets a key. */
  function checkSettingChanges(context: SettingsContext, values: Record<string, unknown>): void {
    for (const [key, value] of Object.entries(values)) {
      if (!(keys as string[]).includes(key)) {
        throw new HttpError(400, 'unknown_setting', `${key} is not a setting that can be changed from the dashboard.`);
      }
      if (isDefinedInConfig(context, key)) {
        throw new HttpError(409, 'defined_in_config',
          `${key} is defined in the configuration file and cannot be changed from the dashboard.`, undefined, { key });
      }
      if (value !== null && !Value.Check(definitions[key].schema, value)) {
        throw new HttpError(400, 'invalid_setting', `${key} has an invalid value.`);
      }
    }
  }

  /** The log store's limits, from the settings every app has (LOG-15). */
  function retentionLimits(context: SettingsContext): RetentionLimits {
    const values = new Map<string, unknown>(settingStates(context).map((state) => [state.key, state.value]));
    const limit = (key: string) => values.get(key) as number;
    return {
      serverRetentionDays: limit('logs.serverRetentionDays'),
      serverMaxEntries: limit('logs.serverMaxEntries'),
      auditRetentionDays: limit('logs.auditRetentionDays'),
      auditMaxEntries: limit('logs.auditMaxEntries'),
    };
  }

  /** The limits of an uploaded backup, readable while a restore is failed (BAK-11). */
  function backupLimits(context: SettingsContext): { maxZipBytes: number; maxEntries: number; maxUncompressedBytes: number } {
    const limit = (key: string) => settingOrDefault(context, key as Key) as number;
    return {
      maxZipBytes: limit('backup.maxZipBytes'),
      maxEntries: limit('backup.maxEntries'),
      maxUncompressedBytes: limit('backup.maxUncompressedBytes'),
    };
  }

  return { keys, isDefinedInConfig, settingStates, setting, settingOrDefault, checkSettingChanges, retentionLimits, backupLimits };
}

/** An app's settings functions, whatever its settings are. */
export type AppSettings = Omit<ReturnType<typeof defineSettings<Record<string, SettingDefinition>>>, 'setting' | 'settingOrDefault'>;

/** Every setting's effective value by key. */
export type SettingValues = Readonly<Record<string, unknown>>;
