/** Dispatch as the core sees it: its data, API, sign-in modes, routes and jobs. The core builds and runs the server. */
import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import { buildApp as buildCoreApp } from '@agt/core/server/app';
import type { AppDefinition, BuildOptions } from '@agt/core/server/app';
import { SECURITY } from '@agt/core/server/openapi';
import type { AppStartup } from '@agt/core/server/startup';
import type { FastifyInstance } from 'fastify';
import { fieldError } from '../src/lib/errors';
import type { PublicSettings } from '../src/lib/api';
import { registerArticleExportRoutes } from './articleExport';
import { registerArticleRoutes } from './articleRoutes';
import { scheduleArticleJob } from './articleWorkflow';
import { registerArticleWriteRoutes } from './articleWriteRoutes';
import { memberAuthentication } from './authentication';
import { BACKUP } from './backup';
import { registerCivilizationRoutes } from './civilizations';
import { APP_NAME, loadConfig } from './config';
import { setting } from './context';
import type { AppContext } from './context';
import { readDiscordWebhooks, registerDiscordRoutes } from './discord';
import { registerDiscoveryRoutes } from './discoveryRoutes';
import { EMBED_PATH, registerEmbedRoutes } from './embed';
import { iamStatus } from './iam';
import { registerImageRoutes } from './images';
import { registerMemberRoutes } from './memberRoutes';
import { applyRememberMeLimits } from './members';
import { API_DESCRIPTION, errorResponses } from './openapi';
import { deleteIamMemberSessions } from './repository';
import { PublicSettingsSchema } from './schemas';
import { logUnavailable } from './startup';

export function publicSettings(context: AppContext): PublicSettings {
  return {
    siteTitle: setting(context, 'site.title'),
    supportUrl: setting(context, 'site.supportUrl'),
    publicUrl: context.config.publicUrl,
    iam: iamSignIn(context),
    rememberMe: { enabled: setting(context, 'session.rememberMe'), days: setting(context, 'session.rememberMeDays') },
    uploads: { membersManage: setting(context, 'uploads.membersManage'), maxImageBytes: setting(context, 'uploads.maxImageBytes') },
    embedOrigins: context.config.embed.allowedOrigins,
  };
}

/** IAM-1, IAM-10: `signIn` while AGT sign-in is available, with AGT IAM's address for the links to it. */
function iamSignIn(context: AppContext): PublicSettings['iam'] {
  const { available } = iamStatus(context);
  return available && context.config.iam.baseUrl ? { signIn: true, url: context.config.iam.baseUrl } : { signIn: false };
}

function register(fastify: FastifyInstance, context: AppContext): void {
  const app = fastify.withTypeProvider<TypeBoxTypeProvider>();
  // MEM-11 at startup: the effective Remember me values, `config.yaml` included, limit the stored sessions.
  applyRememberMeLimits(context);
  scheduleArticleJob(app, context);

  app.get('/api/settings/public', {
    config: { writesData: false },
    schema: {
      operationId: 'getPublicSettings', tags: ['public'], summary: 'Returns the settings the public pages need.',
      security: SECURITY.public,
      response: { 200: PublicSettingsSchema, ...errorResponses },
    },
  }, async () => publicSettings(context));

  registerMemberRoutes(app, context);
  registerArticleRoutes(app, context);
  registerDiscoveryRoutes(app, context);
  registerArticleWriteRoutes(app, context);
  registerArticleExportRoutes(app, context);
  registerImageRoutes(app, context);
  registerDiscordRoutes(app, context);
  registerCivilizationRoutes(app, context);
  registerEmbedRoutes(app, context);
}

export const DISPATCH: AppDefinition<AppContext> & AppStartup<AppContext> = {
  ...BACKUP,
  name: APP_NAME,
  loadConfig,
  ownContext: (env) => ({
    // A webhook URL that is set but is not one refuses startup, naming the variable, never its value (DSC-1).
    discordWebhooks: readDiscordWebhooks(env),
    iamApiKey: env.AGT_DISPATCH_IAM_API_KEY?.trim() || null,
  }),
  logWarnings: logUnavailable,
  api: API_DESCRIPTION,
  errorResponses,
  fieldError,
  authentication: memberAuthentication,
  embedPages: (context) => [{ path: EMBED_PATH, file: 'embed.html', allowedOrigins: context.config.embed.allowedOrigins }],
  onSettingsChange: (context, before) => {
    // IAM-8: turning AGT sign-in off ends every AGT member's sessions in the same write.
    if (before['iam.enabled'] === true && !setting(context, 'iam.enabled')) deleteIamMemberSessions(context.db);
    // MEM-11: turning Remember me off or lowering its days limits the remembered sessions in the same write.
    applyRememberMeLimits(context, { enabled: before['session.rememberMe'] === true, days: Number(before['session.rememberMeDays']) });
  },
  register,
};

/** Dispatch's server without listening, for the tests. */
export const buildApp = (context: AppContext, options?: BuildOptions): Promise<FastifyInstance> => buildCoreApp(DISPATCH, context, options);
