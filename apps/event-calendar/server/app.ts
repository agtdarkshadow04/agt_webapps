/** The app as the core sees it: its data, members, images, settings and routes. The core builds and runs the server. */
import { readIamApiKey } from '@agt/agt-sign-in/server/config';
import { agtSignInMethod } from '@agt/agt-sign-in/server/method';
import { publicAgtSignIn } from '@agt/agt-sign-in/server/status';
import type { AppDefinition } from '@agt/core/server/app';
import { asOperationOwner } from '@agt/core/server/dataWrite';
import type { AppStartup } from '@agt/core/server/startup';
import { MEMBER_ROLES } from '../src/lib/api';
import { adminEventRoutes } from './adminEventRoutes';
import { adminListRoutes } from './adminListRoutes';
import { BACKUP } from './backup';
import { APP_NAME, loadConfig } from './config';
import { SETTINGS } from './context';
import type { AppContext } from './context';
import { ensureCaptchaKey } from './captcha';
import { eventRoutes } from './eventRoutes';
import { IMAGES } from './images';
import { memberEventRoutes } from './memberEventRoutes';
import { API_DESCRIPTION } from './openapi';
import { PUBLIC_SETTINGS, errorResponses } from './schemas';
import { submissionRoutes } from './submissionRoutes';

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
      iam: publicAgtSignIn(context), glyphToolUrl: SETTINGS.setting(context, 'site.glyphToolUrl'), submissionsOpen: SETTINGS.setting(context, 'submissions.enabled'),
    }),
  },
  routes: (context) => [...eventRoutes(context), ...submissionRoutes(context), ...memberEventRoutes(context), ...adminEventRoutes(context), ...adminListRoutes(context)],
  start: (_app, { db }) => asOperationOwner(() => ensureCaptchaKey(db)),
};
