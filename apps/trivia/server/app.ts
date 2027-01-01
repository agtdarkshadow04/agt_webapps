/** The app as the core sees it: its data, members, images, settings and routes. The core builds and runs the server. */
import { readIamApiKey } from '@agt/agt-sign-in/server/config';
import { agtSignInMethod } from '@agt/agt-sign-in/server/method';
import { publicAgtSignIn } from '@agt/agt-sign-in/server/status';
import type { AppDefinition } from '@agt/core/server/app';
import { asOperationOwner } from '@agt/core/server/dataWrite';
import type { AppStartup } from '@agt/core/server/startup';
import { MEMBER_ROLES } from '../src/lib/api';
import { ensureAttemptKey } from './attempts';
import { BACKUP } from './backup';
import { APP_NAME, loadConfig } from './config';
import { SETTINGS } from './context';
import type { AppContext } from './context';
import { IMAGES } from './images';
import { API_DESCRIPTION } from './openapi';
import { quizRoutes } from './quizRoutes';
import { PUBLIC_SETTINGS, errorResponses } from './schemas';

export const APP: AppDefinition<AppContext> & AppStartup<AppContext> = {
  ...BACKUP,
  name: APP_NAME,
  loadConfig,
  ownContext: (env) => ({ iamApiKey: readIamApiKey(APP_NAME, env) }),
  api: API_DESCRIPTION,
  errorResponses,
  members: { roles: MEMBER_ROLES, securityLevels: false, signInMethods: [agtSignInMethod()] },
  images: IMAGES,
  publicSettings: {
    schema: PUBLIC_SETTINGS,
    values: (context) => ({
      iam: publicAgtSignIn(context),
      quiz: { shortLength: SETTINGS.setting(context, 'quiz.shortLength'), longLength: SETTINGS.setting(context, 'quiz.longLength') },
    }),
  },
  routes: quizRoutes,
  start: (_app, { db }) => asOperationOwner(() => ensureAttemptKey(db)),
};
