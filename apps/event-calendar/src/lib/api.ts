/** Shapes of the API that the server and the browser share, and the members' roles. */
import type { PublicAgtSignIn } from '@agt/agt-sign-in/lib/agtSignIn';
import { roleOrder } from '@agt/core/lib/members';
import type { CorePublicSettings, ImagePublicSettings, MemberPublicSettings } from '@agt/core/lib/publicSettings';

/** What the public pages know of the settings. */
export interface PublicSettings extends CorePublicSettings, MemberPublicSettings, ImagePublicSettings {
  iam: PublicAgtSignIn;
  glyphToolUrl: string;
  /** Whether anyone can submit an event at the moment. */
  submissionsOpen: boolean;
}

/** Least powerful first. */
export const MEMBER_ROLES = ['Editor', 'Moderator'] as const;

declare module '@agt/core/lib/members' {
  interface AppMembers { role: (typeof MEMBER_ROLES)[number] }
}

/** Whether `role` is `minimum` or more powerful. */
export const roleAtLeast = roleOrder(MEMBER_ROLES);
