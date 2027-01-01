/** The app as the core sees it: its data, members, images, settings and routes. The core builds and runs the server. */
import { readIamApiKey } from '@agt/agt-sign-in/server/config';
import { agtSignInMethod } from '@agt/agt-sign-in/server/method';
import { publicAgtSignIn } from '@agt/agt-sign-in/server/status';
import type { AppDefinition } from '@agt/core/server/app';
import type { AppStartup } from '@agt/core/server/startup';
import { MEMBER_ROLES } from '../src/lib/api';
import { BACKUP } from './backup';
import { articleRoutes } from './articleRoutes';
import { APP_NAME, loadConfig } from './config';
import { SETTINGS } from './context';
import type { AppContext } from './context';
import { DRAFTS } from './drafts';
import { feedbackRoutes } from './feedbackRoutes';
import { IMAGES } from './images';
import { API_DESCRIPTION } from './openapi';
import { PUBLIC_SETTINGS, errorResponses } from './schemas';
import { tagRoutes } from './tagRoutes';

export const APP: AppDefinition<AppContext> & AppStartup<AppContext> = {
  ...BACKUP,
  name: APP_NAME,
  loadConfig,
  ownContext: (env) => ({ iamApiKey: readIamApiKey(APP_NAME, env) }),
  api: API_DESCRIPTION,
  errorResponses,
  members: { roles: MEMBER_ROLES, securityLevels: true, signInMethods: [agtSignInMethod()] },
  images: IMAGES,
  drafts: DRAFTS,
  publicSettings: { schema: PUBLIC_SETTINGS, values: (context) => ({
      iam: publicAgtSignIn(context),
      siteSubtitle: SETTINGS.setting(context, 'site.subtitle'),
      publicBrowsing: SETTINGS.setting(context, 'access.allowPublicBrowsing'),
      newArticleLevel: SETTINGS.setting(context, 'articles.defaultLevel'),
    }) },
  // `start` is for the app's own jobs, such as one that runs every hour. This app has none.
  routes: (context) => [...articleRoutes(context), ...tagRoutes(context), ...feedbackRoutes(context)],
};
