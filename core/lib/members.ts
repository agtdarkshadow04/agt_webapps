/** Member accounts (spec §9.4): their shapes in the API, roles, security levels and the rules of their fields (FE-6). */
import { coreFieldError } from './errors';
import type { CoreFieldCode, FieldError } from './errors';
import { lengthOf } from './validation';

/**
 * An app names its roles here, so that `member.role` has their type everywhere:
 * `declare module '@agt/core/lib/members' { interface AppMembers { role: 'Editor' | 'Moderator' } }`.
 */
export interface AppMembers {}
export type MemberRole = AppMembers extends { role: infer Role extends string } ? Role : string;

/** `roleAtLeast(role, minimum)` for an app's roles, least powerful first (MEM-1). */
export const roleOrder = <Role extends string>(roles: readonly Role[]) =>
  (role: Role, minimum: Role): boolean => roles.indexOf(role) >= roles.indexOf(minimum);

/** AGT security levels (MEM-2): a member at level N reads content at level N or below; visitors read level 0. */
export const SECURITY_LEVELS = [0, 1, 2, 3, 4, 5] as const;
export type SecurityLevel = (typeof SECURITY_LEVELS)[number];

/** Each level's own colour in every AGT app, by its number: a `Chip` shows it with `color`. */
export const SECURITY_LEVEL_COLORS = ['#2aff00', '#00f4ff', '#f198e2', '#fd0303', '#ff9300', '#3287f0'] as const;

export const isSecurityLevel = (value: unknown): value is SecurityLevel => (SECURITY_LEVELS as readonly unknown[]).includes(value);

/** The `authSource` of the accounts the Admin creates. Every other way to sign in has a name of its own. */
export const LOCAL = 'local';

/** The signed-in member (MEM-6). */
export interface MemberSession {
  id: string;
  /** A local member's username; for any other member, the display name. */
  username: string;
  displayName: string;
  role: MemberRole;
  /** 0 in an app without security levels, whose API leaves it out. */
  securityLevel: SecurityLevel;
  authSource: string;
}

/** A member as the Admin sees them (MEM-7). A way to sign in may add fields of its own. */
export interface AdminMember extends MemberSession {
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export const MEMBER_LIMITS = {
  username: { min: 3, max: 64 },
  password: { min: 12, max: 1024 },
  /** As long as an AGT Traveller Name. */
  displayName: { max: 42 },
} as const;

type MemberFieldError = FieldError<CoreFieldCode>;
const MEMBER_USERNAME = /^[a-z0-9_.-]{3,64}$/;

/** Sign-in and the Members tab trim a username and lowercase it (MEM-3). */
export const normalizeMemberUsername = (username: string): string => username.trim().toLowerCase();

/** A local member's username (MEM-3): after trimming and lowercasing, `^[a-z0-9_.-]{3,64}$`. */
export function memberUsernameError(username: string, field = 'username'): MemberFieldError | null {
  const value = normalizeMemberUsername(username);
  const { min, max } = MEMBER_LIMITS.username;
  if (!value) return coreFieldError(field, 'required', 'The username');
  if (value.length < min) return coreFieldError(field, 'too_short', 'The username', { min });
  if (value.length > max) return coreFieldError(field, 'too_long', 'The username', { max });
  if (!MEMBER_USERNAME.test(value)) return coreFieldError(field, 'invalid_format', 'The username');
  return null;
}

/** A member's new password: 12–1024 characters (AUTH-3). */
export function newPasswordError(password: string, field = 'password'): MemberFieldError | null {
  const length = lengthOf(password);
  const { min, max } = MEMBER_LIMITS.password;
  if (!length) return coreFieldError(field, 'required', 'The password');
  if (length < min) return coreFieldError(field, 'too_short', 'The password', { min });
  if (length > max) return coreFieldError(field, 'too_long', 'The password', { max });
  return null;
}

/** A display name, trimmed: 1–42 characters, no control characters. */
export function displayNameError(displayName: string, field = 'displayName'): MemberFieldError | null {
  const value = displayName.trim();
  const { max } = MEMBER_LIMITS.displayName;
  if (!value) return coreFieldError(field, 'required', 'The display name');
  if (lengthOf(value) > max) return coreFieldError(field, 'too_long', 'The display name', { max });
  if (/\p{Cc}/u.test(value)) return coreFieldError(field, 'invalid_format', 'The display name');
  return null;
}
