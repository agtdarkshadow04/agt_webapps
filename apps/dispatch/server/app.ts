/** Dispatch as the core sees it: its data, API, members, routes and jobs. The core builds and runs the server. */
import { buildApp as buildCoreApp } from '@agt/core/server/app';
import type { AppDefinition, BuildOptions } from '@agt/core/server/app';
import { route } from '@agt/core/server/route';
import type { RouteDefinition } from '@agt/core/server/route';
import type { AppStartup } from '@agt/core/server/startup';
import type { FastifyInstance } from 'fastify';
import { fieldError } from '../src/lib/errors';
import type { PublicSettings } from '../src/lib/api';
import { articleExportRoutes } from './articleExport';
import { articleRoutes } from './articleRoutes';
import { scheduleArticleJob } from './articleWorkflow';
import { articleWriteRoutes } from './articleWriteRoutes';
import { memberAuthentication } from './authentication';
import { BACKUP } from './backup';
import { civilizationRoutes, scheduleCivilizationSync } from './civilizations';
import { APP_NAME, loadConfig } from './config';
import { setting } from './context';
import type { AppContext } from './context';
import { discordRoutes, readDiscordWebhooks, scheduleDiscordSender } from './discord';
import { discoveryRoutes } from './discoveryRoutes';
import { EMBED_PATH, embedRoutes } from './embed';
import { iamStatus } from './iam';
import { imageRoutes, scheduleUploadExpiry } from './images';
import { memberRoutes } from './memberRoutes';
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

const routes = (context: AppContext): RouteDefinition[] => [
  route({
    method: 'GET', url: '/api/settings/public', auth: 'none', writesData: false,
    operationId: 'getPublicSettings', tag: 'public', summary: 'Returns the settings the public pages need.',
    schema: { response: { 200: PublicSettingsSchema } },
    handler: async () => publicSettings(context),
  }),
  ...memberRoutes(context),
  ...articleRoutes(context),
  ...discoveryRoutes(context),
  ...articleWriteRoutes(context),
  ...articleExportRoutes(context),
  ...imageRoutes(context),
  ...discordRoutes(context),
  ...civilizationRoutes(context),
  ...embedRoutes(context),
];

function start(app: FastifyInstance, context: AppContext): void {
  // MEM-11 at startup: the effective Remember me values, `config.yaml` included, limit the stored sessions.
  applyRememberMeLimits(context);
  scheduleArticleJob(app, context);
  scheduleUploadExpiry(app, context);
  scheduleDiscordSender(app, context);
  scheduleCivilizationSync(app, context);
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
  memberAuthentication,
  embedPages: (context) => [{ path: EMBED_PATH, file: 'embed.html', allowedOrigins: context.config.embed.allowedOrigins }],
  onSettingsChange: (context, before) => {
    // IAM-8: turning AGT sign-in off ends every AGT member's sessions in the same write.
    if (before['iam.enabled'] === true && !setting(context, 'iam.enabled')) deleteIamMemberSessions(context.db);
    // MEM-11: turning Remember me off or lowering its days limits the remembered sessions in the same write.
    applyRememberMeLimits(context, { enabled: before['session.rememberMe'] === true, days: Number(before['session.rememberMeDays']) });
  },
  routes,
  start,
};

/** Dispatch's server without listening, for the tests. */
export const buildApp = (context: AppContext, options?: BuildOptions): Promise<FastifyInstance> => buildCoreApp(DISPATCH, context, options);
