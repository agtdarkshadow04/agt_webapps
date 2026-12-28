/** The dashboard's Settings tab over the API (CFG-6 to CFG-8): the settings with their source, and changing them. */
import { Type } from '@sinclair/typebox';
import { setAudit } from './audit';
import type { CoreContext } from './context';
import { route } from './route';
import type { RouteDefinition } from './route';
import { deleteSetting, setSetting } from './repository/settings';
import type { AppSettings, SettingValues } from './settings';

const SettingStateSchema = Type.Object({
  key: Type.String(),
  value: Type.Unknown(),
  source: Type.Union([Type.Literal('config'), Type.Literal('dashboard'), Type.Literal('default')]),
  locked: Type.Boolean({ description: 'True when config.yaml defines the key; the dashboard cannot change it.' }),
  default: Type.Unknown(),
  description: Type.String(),
});

const SettingsUpdateSchema = Type.Object({
  values: Type.Record(Type.String(), Type.Unknown(), {
    description: 'Setting key → new value, or null to reset it to its default.',
  }),
}, { additionalProperties: false });

export interface SettingsRoutesOptions<Context extends CoreContext> {
  settings: AppSettings;
  onSettingsChange?: (context: Context, before: SettingValues) => void;
}

export function settingsRoutes<Context extends CoreContext>(
  context: Context, { settings, onSettingsChange }: SettingsRoutesOptions<Context>,
): RouteDefinition[] {
  const values = (): SettingValues => Object.fromEntries(settings.settingStates(context).map((state) => [state.key, state.value]));

  return [
    route({
      method: 'GET', url: '/api/admin/settings', auth: 'admin', writesData: false,
      operationId: 'listSettings', tag: 'admin',
      summary: 'Lists dashboard settings with their effective value and source.',
      schema: { response: { 200: Type.Array(SettingStateSchema) } },
      handler: async () => settings.settingStates(context),
    }),

    // `null` resets a key to its default. The whole request is refused if `config.yaml` defines any of its keys: the
    // file always wins, and that is enforced here, not only in the UI.
    route({
      method: 'PUT', url: '/api/admin/settings', auth: 'admin', writesData: true,
      operationId: 'updateSettings', tag: 'admin',
      summary: 'Changes dashboard settings. Keys defined in config.yaml are rejected with 409 defined_in_config.',
      schema: { body: SettingsUpdateSchema, response: { 200: Type.Array(SettingStateSchema) } },
      handler: async (request) => {
        const entries = Object.entries(request.body.values);
        settings.checkSettingChanges(context, request.body.values);
        const before = values();
        context.db.transaction(() => {
          for (const [key, value] of entries) {
            if (value === null) deleteSetting(context.db, key);
            else setSetting(context.db, key, value);
          }
          onSettingsChange?.(context, before);
        })();
        const after = values();
        setAudit(request, {
          targetType: 'settings',
          details: { changes: entries.map(([key]) => ({ key, old: before[key] ?? null, new: after[key] ?? null })) },
        });
        return settings.settingStates(context);
      },
    }),
  ];
}
