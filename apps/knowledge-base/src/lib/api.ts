/** Shapes of the API that the server and the browser share, and the members' roles. */
import type { PublicAgtSignIn } from '@agt/agt-sign-in/lib/agtSignIn';
import { roleOrder } from '@agt/core/lib/members';
import type { SecurityLevel } from '@agt/core/lib/members';
import type { CorePublicSettings, ImagePublicSettings, MemberPublicSettings } from '@agt/core/lib/publicSettings';

/** What the public pages know of the settings. */
export interface PublicSettings extends CorePublicSettings, MemberPublicSettings, ImagePublicSettings {
  iam: PublicAgtSignIn;
  /** Shown under the title of the front page. */
  siteSubtitle: string;
  /** Whether visitors may read the articles of level 0. */
  publicBrowsing: boolean;
  /** The security level a new article starts with, or its writer's own if that is lower. */
  newArticleLevel: SecurityLevel;
}

/** Least powerful first. */
export const MEMBER_ROLES = ['Editor', 'Moderator'] as const;

declare module '@agt/core/lib/members' {
  interface AppMembers { role: (typeof MEMBER_ROLES)[number] }
}

/** Whether `role` is `minimum` or more powerful. */
export const roleAtLeast = roleOrder(MEMBER_ROLES);
