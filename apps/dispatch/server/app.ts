/** Dispatch as the core sees it: its data, API, members, routes and jobs. The core builds and runs the server. */
import { buildApp as buildCoreApp } from '@agt/core/server/app';
import type { AppDefinition, BuildOptions } from '@agt/core/server/app';
import { route } from '@agt/core/server/route';
import type { RouteDefinition } from '@agt/core/server/route';
import type { AppStartup } from '@agt/core/server/startup';
import { readIamApiKey } from '@agt/agt-sign-in/server/config';
import { agtSignInMethod } from '@agt/agt-sign-in/server/method';
import { publicAgtSignIn } from '@agt/agt-sign-in/server/status';
import { readDiscordWebhooks } from '@agt/discord/server/config';
import { discordRoutes } from '@agt/discord/server/routes';
import { scheduleDiscordSender } from '@agt/discord/server/sender';
import { logDiscordUnavailable } from '@agt/discord/server/status';
import type { FastifyInstance } from 'fastify';
import { MEMBER_ROLES } from '../src/lib/api';
import type { PublicSettings } from '../src/lib/api';
import { articleExportRoutes } from './articleExport';
import { articleRoutes } from './articleRoutes';
import { scheduleArticleJob } from './articleWorkflow';
import { articleWriteRoutes } from './articleWriteRoutes';
import { BACKUP } from './backup';
import { civilizationRoutes, scheduleCivilizationSync } from './civilizations';
import { APP_NAME, DISCORD_WEBHOOKS, loadConfig } from './config';
import { setting } from './context';
import type { AppContext } from './context';
import { DISCORD_MESSAGES } from './discord';
import { discoveryRoutes } from './discoveryRoutes';
import { EMBED_PATH, embedRoutes } from './embed';
import { IMAGES } from './images';
import { API_DESCRIPTION, errorResponses } from './openapi';
import { PublicSettingsSchema } from './schemas';

export function publicSettings(context: AppContext): PublicSettings {
  return {
    siteTitle: setting(context, 'site.title'),
    supportUrl: setting(context, 'site.supportUrl'),
    publicUrl: context.config.publicUrl,
    iam: publicAgtSignIn(context),
    rememberMe: { enabled: setting(context, 'session.rememberMe'), days: setting(context, 'session.rememberMeDays') },
    uploads: { membersManage: setting(context, 'uploads.membersManage'), maxImageBytes: setting(context, 'uploads.maxImageBytes') },
    embedOrigins: context.config.embed.allowedOrigins,
  };
}

const routes = (context: AppContext): RouteDefinition[] => [
  route({
    method: 'GET', url: '/api/settings/public', auth: 'none', writesData: false,
    operationId: 'getPublicSettings', tag: 'public', summary: 'Returns the settings the public pages need.',
    schema: { response: { 200: PublicSettingsSchema } },
    handler: async () => publicSettings(context),
  }),
  ...articleRoutes(context),
  ...discoveryRoutes(context),
  ...articleWriteRoutes(context),
  ...articleExportRoutes(context),
  ...discordRoutes(context, DISCORD_MESSAGES),
  ...civilizationRoutes(context),
  ...embedRoutes(context),
];

function start(app: FastifyInstance, context: AppContext): void {
  scheduleArticleJob(app, context);
  scheduleDiscordSender(app, context, DISCORD_MESSAGES);
  scheduleCivilizationSync(app, context);
}

export const DISPATCH: AppDefinition<AppContext> & AppStartup<AppContext> = {
  ...BACKUP,
  name: APP_NAME,
  loadConfig,
  ownContext: (env) => ({
    // A webhook URL that is set but is not one refuses startup, naming the variable, never its value (DSC-1).
    discordWebhooks: readDiscordWebhooks(APP_NAME, DISCORD_WEBHOOKS, env),
    iamApiKey: readIamApiKey(APP_NAME, env),
  }),
  logWarnings: logDiscordUnavailable,
  api: API_DESCRIPTION,
  errorResponses,
  // Reader < Reporter < Editor < Chief Editor (docs/PLAN.md §3). What a member reads depends only on their level (MEM-2).
  members: { roles: MEMBER_ROLES, securityLevels: true, signInMethods: [agtSignInMethod()] },
  images: IMAGES,
  embedPages: (context) => [{ path: EMBED_PATH, file: 'embed.html', allowedOrigins: context.config.embed.allowedOrigins }],
  routes,
  start,
};

/** Dispatch's server without listening, for the tests. */
export const buildApp = (context: AppContext, options?: BuildOptions): Promise<FastifyInstance> => buildCoreApp(DISPATCH, context, options);
