/** Shapes of the JSON API shared by the server and the browser. */
import type { PublicAgtSignIn } from '@agt/agt-sign-in/lib/agtSignIn';
import { roleOrder } from '@agt/core/lib/members';

/** What the public pages need from the settings (CFG-10). */
export interface PublicSettings {
  siteTitle: string;
  supportUrl: string;
  /** The address visitors use (`site.publicUrl`, config file only), or null when unset (CFG-10). */
  publicUrl: string | null;
  /** AGT sign-in (IAM-1): `signIn` while it is available; `url` is `iam.baseUrl` then (IAM-10). */
  iam: PublicAgtSignIn;
  /** Remember me (MEM-11): whether members may stay signed in on a device, and for how many days. */
  rememberMe: { enabled: boolean; days: number };
  /** Images (UPL-5): whether members manage their own uploads, and the largest image they may upload. */
  uploads: { membersManage: boolean; maxImageBytes: number };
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

/** One Discord webhook's status for the Admin (DSC-1, DSC-5). */
export interface DiscordWebhookStatus {
  name: 'announce' | 'staff';
  enabled: boolean;
  available: boolean;
  missing: ('webhookUrl' | 'publicUrl')[];
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}
