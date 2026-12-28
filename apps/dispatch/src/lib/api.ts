/** Shapes of the JSON API shared by the server and the browser. */
import type { PublicAgtSignIn } from '@agt/agt-sign-in/lib/agtSignIn';
import { roleOrder } from '@agt/core/lib/members';
import type { CorePublicSettings, ImagePublicSettings, MemberPublicSettings } from '@agt/core/lib/publicSettings';

/** What the public pages need from the settings (CFG-10). */
export interface PublicSettings extends CorePublicSettings, MemberPublicSettings, ImagePublicSettings {
  /** AGT sign-in (IAM-1): `signIn` while it is available; `url` is `iam.baseUrl` then (IAM-10). */
  iam: PublicAgtSignIn;
  /** The sites that may frame the embed (`embed.allowedOrigins`): `['*']` for any, `[]` for none (EMB-2, #36). */
  embedOrigins: string[];
}

// ------------------------------------------------------------------ members (spec §9.4, #6)

/** Member roles, least powerful first (MEM-1, docs/PLAN.md §3). */
export const MEMBER_ROLES = ['Reader', 'Reporter', 'Editor', 'Chief Editor'] as const;

declare module '@agt/core/lib/members' {
  interface AppMembers { role: (typeof MEMBER_ROLES)[number] }
}

/** True when `role` is `minimum` or more powerful. The server authorizes every member route with it (MEM-1). */
export const roleAtLeast = roleOrder(MEMBER_ROLES);

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}
