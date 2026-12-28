import type { FastifyInstance } from 'fastify';
import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import { Type } from '@sinclair/typebox';
import { setAudit } from '@agt/core/server/audit';
import type { AppContext } from './context';
import { checkSettingChanges, setting, settingStates } from './context';
import { registerLogRoutes } from './logRoutes';
import { SECURITY } from '@agt/core/server/openapi';
import { errorResponses } from './openapi';
import { applyRememberMeLimits, rememberMeValues } from './members';
import { deleteIamMemberSessions } from './repository';
import { deleteSetting, setSetting } from '@agt/core/server/repository/settings';
import { SettingStateSchema, SettingsUpdateSchema } from './schemas';

/** OpenAPI metadata shared by admin routes. */
const read = (operationId: string, tags: string[], summary: string) =>
  ({ operationId, tags, summary, security: SECURITY.adminRead });
const write = (operationId: string, tags: string[], summary: string) =>
  ({ operationId, tags, summary, security: SECURITY.adminWrite });

/** Admin-only API. Every route requires a valid session; mutations also require the CSRF header. */
export async function registerAdminRoutes(fastify: FastifyInstance, context: AppContext): Promise<void> {
  const app = fastify.withTypeProvider<TypeBoxTypeProvider>();

  // The session and CSRF checks are the one authentication hook's (the core's authentication.ts, AUTH-9).

  // ------------------------------------------------------------- settings

  app.get('/api/admin/settings', {
    config: { writesData: false },
    schema: {
      ...read('listSettings', ['admin'], 'Lists dashboard settings with their effective value and source.'),
      response: { 200: Type.Array(SettingStateSchema), ...errorResponses },
    },
  }, async () => settingStates(context));

  /**
   * Updates dashboard settings. `null` resets a key to its default. The whole
   * request is rejected if any key is defined in config.yaml: the config file
   * always wins and is enforced here, not only in the UI.
   */
  app.put('/api/admin/settings', {
    config: { writesData: true },
    schema: {
      ...write('updateSettings', ['admin'],
        'Changes dashboard settings. Keys defined in config.yaml are rejected with 409 defined_in_config.'),
      body: SettingsUpdateSchema,
      response: { 200: Type.Array(SettingStateSchema), ...errorResponses },
    },
  }, async (request) => {
    const entries = Object.entries(request.body.values);
    checkSettingChanges(context, request.body.values);
    const before = new Map(settingStates(context).map((state) => [state.key as string, state.value]));
    const rememberMeBefore = rememberMeValues(context);
    context.db.transaction(() => {
      for (const [key, value] of entries) {
        if (value === null) deleteSetting(context.db, key);
        else setSetting(context.db, key, value);
      }
      // IAM-8: turning AGT sign-in off ends every AGT member's sessions in the same write.
      if (before.get('iam.enabled') === true && setting(context, 'iam.enabled') === false) deleteIamMemberSessions(context.db);
      // MEM-11: turning Remember me off or lowering its days limits the remembered sessions in the same write.
      applyRememberMeLimits(context, rememberMeBefore);
    })();
    const after = settingStates(context);
    setAudit(request, {
      targetType: 'settings',
      details: {
        changes: entries.map(([key]) => ({
          key, old: before.get(key) ?? null, new: after.find((state) => state.key === key)?.value ?? null,
        })),
      },
    });
    return after;
  });

  // ------------------------------------------------------------- logs

  registerLogRoutes(app, context);
}
