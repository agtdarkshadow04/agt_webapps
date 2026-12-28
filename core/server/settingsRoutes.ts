/** The dashboard's Settings tab over the API (CFG-6 to CFG-8): the settings with their source, and changing them. */
import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import { Type } from '@sinclair/typebox';
import type { TSchema } from '@sinclair/typebox';
import type { FastifyInstance } from 'fastify';
import { setAudit } from './audit';
import type { CoreContext } from './context';
import { SECURITY } from './openapi';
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
  /** The error responses every route of the app declares (API-11). */
  errorResponses: { default: TSchema };
}

export function registerSettingsRoutes<Context extends CoreContext>(
  fastify: FastifyInstance, context: Context, { settings, onSettingsChange, errorResponses }: SettingsRoutesOptions<Context>,
): void {
  const app = fastify.withTypeProvider<TypeBoxTypeProvider>();
  const values = (): SettingValues => Object.fromEntries(settings.settingStates(context).map((state) => [state.key, state.value]));

  app.get('/api/admin/settings', {
    config: { writesData: false },
    schema: {
      operationId: 'listSettings', tags: ['admin'], summary: 'Lists dashboard settings with their effective value and source.',
      security: SECURITY.adminRead,
      response: { 200: Type.Array(SettingStateSchema), ...errorResponses },
    },
  }, async () => settings.settingStates(context));

  /**
   * Updates dashboard settings. `null` resets a key to its default. The whole
   * request is rejected if any key is defined in config.yaml: the config file
   * always wins and is enforced here, not only in the UI.
   */
  app.put('/api/admin/settings', {
    config: { writesData: true },
    schema: {
      operationId: 'updateSettings', tags: ['admin'],
      summary: 'Changes dashboard settings. Keys defined in config.yaml are rejected with 409 defined_in_config.',
      security: SECURITY.adminWrite,
      body: SettingsUpdateSchema,
      response: { 200: Type.Array(SettingStateSchema), ...errorResponses },
    },
  }, async (request) => {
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
  });
}
