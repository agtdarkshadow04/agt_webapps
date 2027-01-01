/** The app as the core sees it: its data, members, images, settings and routes. The core builds and runs the server. */
import { readIamApiKey } from '@agt/agt-sign-in/server/config';
import { agtSignInMethod } from '@agt/agt-sign-in/server/method';
import { publicAgtSignIn } from '@agt/agt-sign-in/server/status';
import type { AppDefinition } from '@agt/core/server/app';
import type { AppStartup } from '@agt/core/server/startup';
import { readDiscordWebhooks } from '@agt/discord/server/config';
import { discordRoutes } from '@agt/discord/server/routes';
import { scheduleDiscordSender } from '@agt/discord/server/sender';
import { logDiscordUnavailable } from '@agt/discord/server/status';
import { MEMBER_ROLES } from '../src/lib/api';
import { adminLogRoutes } from './adminLogRoutes';
import { BACKUP } from './backup';
import { APP_NAME, DISCORD_WEBHOOKS, loadConfig } from './config';
import { SETTINGS } from './context';
import type { AppContext } from './context';
import { DISCORD_MESSAGES } from './discord';
import { DRAFTS } from './drafts';
import { IMAGES } from './images';
import { memberLogRoutes } from './memberLogRoutes';
import { API_DESCRIPTION } from './openapi';
import { publicLogRoutes } from './publicLogRoutes';
import { PUBLIC_SETTINGS, errorResponses } from './schemas';

export const APP: AppDefinition<AppContext> & AppStartup<AppContext> = {
  ...BACKUP,
  name: APP_NAME,
  loadConfig,
  ownContext: (env) => ({
    iamApiKey: readIamApiKey(APP_NAME, env),
    discordWebhooks: readDiscordWebhooks(APP_NAME, DISCORD_WEBHOOKS, env),
  }),
  logWarnings: logDiscordUnavailable,
  api: API_DESCRIPTION,
  errorResponses,
  members: { roles: MEMBER_ROLES, securityLevels: false, signInMethods: [agtSignInMethod()] },
  images: IMAGES,
  drafts: DRAFTS,
  publicSettings: { schema: PUBLIC_SETTINGS, values: (context) => ({
      iam: publicAgtSignIn(context),
      historyAppUrl: SETTINGS.setting(context, 'site.historyAppUrl'),
      htfUrl: SETTINGS.setting(context, 'site.htfUrl'),
      maintainerName: SETTINGS.setting(context, 'site.maintainerName'),
      maintainerUrl: SETTINGS.setting(context, 'site.maintainerUrl'),
    }) },
  routes: (context) => [
    ...publicLogRoutes(context), ...memberLogRoutes(context), ...adminLogRoutes(context), ...discordRoutes(context, DISCORD_MESSAGES),
  ],
  start: (app, context) => scheduleDiscordSender(app, context, DISCORD_MESSAGES),
};
