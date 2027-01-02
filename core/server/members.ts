/**
 * Member accounts (spec §9.4): signing in, sessions with Remember me (MEM-11) and the password change
 * (`MemberAuthService`), and the Admin's Members tab (`AdminMemberService`). Anything that ends a member's access ends
 * their sessions in the same transaction (AUTH-4).
 *
 * Local accounts, with a username and password, are the core's. Another way to sign in is a `SignInMethod`: it finds
 * out who the member is and hands them to `MemberAuthService.completeSignIn()`; accounts and sessions stay the core's.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import type { TSchema } from '@sinclair/typebox';
import type { FastifyBaseLogger } from 'fastify';
import { coreFieldError } from '../lib/errors';
import type { FieldError } from '../lib/errors';
import { LOCAL, displayNameError, memberUsernameError, newPasswordError, normalizeMemberUsername } from '../lib/members';
import type { AdminMember, MemberRole, SecurityLevel } from '../lib/members';
import { errorsOf, isUuidV4 } from '../lib/validation';
import type { CoreContext } from './context';
import { decodeCursor, encodeCursor } from './cursor';
import { HttpError } from './http';
import { checkMemberPassword, hashPassword } from './passwords';
import { deleteDraftsBy } from './repository/drafts';
import * as repo from './repository/members';
import type { RouteDefinition } from './route';
import { tokenHash } from './session';
import type { AppSettings, SettingValues } from './settings';
import type { Db } from './sqlite';

/** Another way to sign in than a local account, such as an account of another AGT service. */
export interface SignInMethod<Context extends CoreContext = CoreContext> {
  /** What `members.auth_source` holds for its members. */
  source: string;
  /** The setting that switches it on. Turning it off ends its members' sessions in the same write. */
  enabledBy?: string;
  /** Its members' sessions count only while it is available. */
  available: (context: Context) => boolean;
  /** The refusal when someone changes here what the other service manages: a name, a role, a level or a password. */
  managedElsewhere: () => HttpError;
  /** Fields of its own that the Admin sees with a member, null for every other member; read from its own table. */
  adminFields?: { schema: Record<string, TSchema>; read: (db: Db, memberId: string) => Record<string, unknown> };
  /** Its own routes, such as the one that signs in. They join the core's in one table (SRV-12). */
  routes?: (app: SignInApp<Context>, context: Context) => RouteDefinition[];
  /** Logs what it is missing while it is switched on, at every start (LOG-8). */
  logWarnings?: (log: FastifyBaseLogger, context: Context) => void;
}

/** What an app with members tells the core about them (MEM-1, MEM-2). */
export interface MembersDefinition<Context extends CoreContext = CoreContext> {
  /**
   * The app's roles, least powerful first. An app that drops or renames one moves its members to another in a
   * migration.
   */
  roles: readonly [MemberRole, ...MemberRole[]];
  /** Whether members have an AGT security level. Without it, the level stays 0 and the API leaves it out. */
  securityLevels: boolean;
  signInMethods?: SignInMethod<Context>[];
}

/** The parts of an app's definition that its members need. */
export interface MembersApp<Context extends CoreContext = CoreContext> {
  members: MembersDefinition<Context>;
  /** With `SESSION_SETTINGS` among them. */
  settings: AppSettings;
}

/** What a `SignInMethod`'s routes need of the app. */
export interface SignInApp<Context extends CoreContext = CoreContext> extends MembersApp<Context> {
  /** The app's name, such as `AGT Example`. */
  title: string;
}

/**
 * Ends the sessions of the members whose way to sign in was just switched off. `before` holds the settings until now.
 */
export function endSwitchedOffSessions<Context extends CoreContext>({ members, settings }: MembersApp<Context>, context: Context, before: SettingValues): void {
  const now = new Map<string, unknown>(settings.settingStates(context).map(({ key, value }) => [key, value]));
  for (const { source, enabledBy } of members.signInMethods ?? []) {
    if (enabledBy && before[enabledBy] === true && now.get(enabledBy) !== true) repo.deleteSessionsOfSource(context.db, source);
  }
}

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/**
 * Whether a remembered session renews now (MEM-11): once less than `rememberMeDays` − r remains, where r is the
 * smaller of one day and half of `rememberMeDays`, so it renews at most about once a day.
 */
export function rememberedSessionRenews(expiresAt: Date, rememberMeDays: number, now = Date.now()): boolean {
  const days = rememberMeDays * DAY_MS;
  return expiresAt.getTime() - now < days - Math.min(DAY_MS, days / 2);
}

export interface RememberMe { enabled: boolean; days: number }

const rememberMeOf = (values: SettingValues): RememberMe =>
  ({ enabled: values['session.rememberMe'] === true, days: Number(values['session.rememberMeDays']) });

/** The effective Remember me settings (CFG-7, MEM-11). */
export const rememberMe = (context: CoreContext, settings: AppSettings): RememberMe =>
  rememberMeOf(Object.fromEntries(settings.settingStates(context).map((state) => [state.key, state.value])));

/**
 * MEM-11's turning-down rules for the effective values, when they change (or at startup, without `before`, which
 * covers `config.yaml`): once it is off, no session stays remembered (local ones end within `session.ttlHours`, the
 * others end); once the days are lower, no remembered session lasts longer than the new number of days from now.
 * Only session rows change, so this is not a data write (BAK-8).
 */
export function applyRememberMeLimits(context: CoreContext, settings: AppSettings, before?: SettingValues): void {
  const now = rememberMe(context, settings);
  const earlier = before && rememberMeOf(before);
  if (!now.enabled) {
    if (!earlier || earlier.enabled) repo.endRememberedSessions(context.db, context.config.sessionTtlHours);
  } else if (!earlier || now.days < earlier.days) {
    repo.capRememberedSessions(context.db, now.days);
  }
}

function validation(errors: FieldError[]): never {
  throw new HttpError(400, 'validation_failed', errors[0].message, errors);
}

/** The one answer to a sign-in that fails, whatever was wrong (MEM-3). */
export const invalidCredentials = () => new HttpError(401, 'invalid_credentials', 'The username or password is incorrect.');
const notFound = () => new HttpError(404, 'not_found', 'The member does not exist.');

const methodOf = <Context extends CoreContext>(app: MembersApp<Context>, member: AdminMember) =>
  app.members.signInMethods?.find((method) => method.source === member.authSource);

/** Refuses a change of what a local account alone lets anyone change here. */
function requireLocal<Context extends CoreContext>(app: MembersApp<Context>, member: AdminMember): void {
  if (member.authSource === LOCAL) return;
  throw methodOf(app, member)?.managedElsewhere() ?? new HttpError(409, 'conflict', 'This member is not managed here.');
}

/** A hash no password matches, checked when there is no local hash, so timing does not tell (MEM-3). */
let dummyHash: Promise<string> | null = null;
const dummy = () => (dummyHash ??= hashPassword(randomBytes(16).toString('hex')));

export interface SignedIn {
  token: string;
  expiresAt: Date;
  remembered: boolean;
  member: AdminMember;
}

/** A member session as the authentication hook sees it; `renewedUntil` when MEM-11 renewed it, so the cookie goes again. */
export interface AuthenticatedMember {
  member: AdminMember;
  renewedUntil?: Date;
}

/** Someone another way to sign in vouches for. */
export interface ExternalMember {
  source: string;
  /** Their member ID, which the method keeps with its own data, or null at their first sign-in. */
  memberId: string | null;
  displayName: string;
  role: MemberRole;
  securityLevel?: SecurityLevel;
  /** The longest a session may last by the other service's word, unless Remember me makes it longer. */
  maxSeconds?: number;
}

export class MemberAuthService<Context extends CoreContext = CoreContext> {
  constructor(private readonly app: MembersApp<Context>, private readonly context: Context) {}

  /**
   * A new session (AUTH-8, MEM-4): `maxSeconds` shortens it; a remembered one, while Remember me is on, ends at the
   * later of `session.rememberMeDays` and that, so ticking the box never shortens it (MEM-11).
   */
  private newSession(member: AdminMember, remember: boolean, maxSeconds = Infinity): SignedIn {
    const { enabled, days } = rememberMe(this.context, this.app.settings);
    const remembered = remember && enabled;
    const token = randomBytes(32).toString('base64url');
    const ttlMs = Math.min(this.context.config.sessionTtlHours * HOUR_MS, maxSeconds * 1000);
    const expiresAt = new Date(Date.now() + (remembered ? Math.max(ttlMs, days * DAY_MS) : ttlMs));
    repo.insertMemberSession(this.context.db, tokenHash(token), member.id, expiresAt, remembered);
    return { token, expiresAt, remembered, member };
  }

  /**
   * A local sign-in (MEM-3). Only a session row is written, so this is not a data write (MEM-6). A wrong username, a
   * wrong password, a deactivated member and one who signs in another way all get the same 401, after checking a hash.
   */
  async login(username: string, password: string, log: FastifyBaseLogger, remember = false): Promise<SignedIn> {
    const normalized = normalizeMemberUsername(username);
    const found = normalized.length <= 64 ? repo.localMemberCredentials(this.context.db, { username: normalized }) : null;
    const ok = await checkMemberPassword(log, password, found?.passwordHash ?? await dummy());
    if (!found || !ok || !found.member.isActive) throw invalidCredentials();
    return this.newSession(found.member, remember);
  }

  /**
   * Signs in someone another way to sign in vouches for, inside its data write: creates the member at their first
   * sign-in, or refreshes their name, role and level; a changed role or level ends their other sessions (IAM-7).
   * `save` keeps the method's own data about the member in the same transaction. A deactivated member is refused and
   * nothing changes.
   */
  completeSignIn(person: ExternalMember, save: (memberId: string) => void, remember = false): SignedIn {
    const { db } = this.context;
    const { displayName, role, source } = person;
    const securityLevel = this.app.members.securityLevels ? person.securityLevel ?? 0 : 0;
    return db.transaction(() => {
      const existing = person.memberId === null ? null : repo.getMember(db, person.memberId);
      if (existing && (!existing.isActive || existing.authSource !== source)) throw invalidCredentials();
      const member = existing
        ? repo.updateMember(db, existing.id, { displayName, role, securityLevel, isActive: true })
        : repo.insertMember(db, { id: randomUUID(), authSource: source, displayName, role, securityLevel });
      if (existing && (existing.role !== role || existing.securityLevel !== securityLevel)) repo.deleteMemberSessions(db, member.id);
      save(member.id);
      return this.newSession(member, remember, person.maxSeconds);
    })();
  }

  /** The session of a token, unless its member signs in a way that is not available now (IAM-8). */
  private find(hash: string | null): ReturnType<typeof repo.memberForSession> {
    const found = hash === null ? null : repo.memberForSession(this.context.db, hash);
    if (!found || found.member.authSource === LOCAL) return found;
    return methodOf(this.app, found.member)?.available(this.context) ? found : null;
  }

  /**
   * The active member of a session token. Renews a local member's remembered session once it is due (MEM-11). Another
   * one is never renewed: the member's role and level are refreshed only when they sign in. Renewing writes only the
   * session row, so it is not a data write (BAK-8).
   */
  authenticate(hash: string | null): AuthenticatedMember | null {
    const found = this.find(hash);
    if (!found) return null;
    const { member } = found;
    if (!found.remembered || member.authSource !== LOCAL) return { member };
    const { enabled, days } = rememberMe(this.context, this.app.settings);
    const expiresAt = new Date(found.expiresAt);
    if (!enabled || !rememberedSessionRenews(expiresAt, days)) return { member };
    const renewedUntil = new Date(Math.max(expiresAt.getTime(), Date.now() + days * DAY_MS));
    repo.setMemberSessionExpiry(this.context.db, hash!, renewedUntil);
    return { member, renewedUntil };
  }

  /** The active member of a session token, without renewing it. */
  session(hash: string | null): AdminMember | null {
    return this.find(hash)?.member ?? null;
  }

  /** Ends the current session, or with `allDevices` every session of its member (MEM-11). */
  logout(hash: string | null, allDevices = false): void {
    if (hash === null) return;
    const found = allDevices ? repo.memberForSession(this.context.db, hash) : null;
    if (found) repo.deleteMemberSessions(this.context.db, found.member.id);
    else repo.deleteMemberSession(this.context.db, hash);
  }

  /**
   * A local member changes their own password (MEM-6): needs the current one and ends every other session of theirs
   * (AUTH-4); the current one stays, still remembered if it was (MEM-11).
   */
  async changePassword(member: AdminMember, currentHash: string, currentPassword: string, password: string, log: FastifyBaseLogger): Promise<AdminMember> {
    requireLocal(this.app, member);
    const found = repo.localMemberCredentials(this.context.db, { id: member.id });
    if (!found || !(await checkMemberPassword(log, currentPassword, found.passwordHash))) throw invalidCredentials();
    const problems = errorsOf(newPasswordError(password));
    if (problems.length > 0) validation(problems);
    const passwordHash = await hashPassword(password);
    this.context.db.transaction(() => {
      repo.updateMemberPassword(this.context.db, member.id, passwordHash);
      repo.deleteMemberSessions(this.context.db, member.id, currentHash);
    })();
    return repo.getMember(this.context.db, member.id)!;
  }
}

/** The routes' schemas have checked the role and the level. */
export interface MemberInput { username: string; displayName: string; role: MemberRole; securityLevel?: number; password: string }
export interface MemberChange { username?: string; displayName: string; role: MemberRole; securityLevel?: number; isActive: boolean }

const usernameTaken = () => coreFieldError('username', 'duplicate', 'The username');
const nameTaken = () => coreFieldError('displayName', 'duplicate', 'The display name');

/** The Admin's Members tab (MEM-7). There is no self-registration. */
export class AdminMemberService<Context extends CoreContext = CoreContext> {
  constructor(private readonly app: MembersApp<Context>, private readonly context: Context) {}

  /** A member with the fields of the ways to sign in. */
  view(member: AdminMember): AdminMember {
    const extra: Record<string, unknown> = {};
    for (const { source, adminFields } of this.app.members.signInMethods ?? []) {
      if (!adminFields) continue;
      for (const field of Object.keys(adminFields.schema)) extra[field] = null;
      if (member.authSource === source) Object.assign(extra, adminFields.read(this.context.db, member.id));
    }
    return { ...extra, ...member };
  }

  list(query: { limit?: number; cursor?: string; q?: string }) {
    const page = repo.listMembers(this.context.db, { limit: query.limit ?? 50, after: decodeCursor(query.cursor), search: (query.q ?? '').trim() });
    const last = page.members.at(-1);
    return {
      items: page.members.map((member) => this.view(member)),
      nextCursor: page.more && last ? encodeCursor(last) : null,
    };
  }

  get(id: string): AdminMember {
    const member = isUuidV4(id) ? repo.getMember(this.context.db, id.toLowerCase()) : null;
    if (!member) throw notFound();
    return member;
  }

  async create(input: MemberInput): Promise<AdminMember> {
    const username = normalizeMemberUsername(input.username);
    const problems = errorsOf(memberUsernameError(input.username), displayNameError(input.displayName), newPasswordError(input.password));
    if (problems.every((problem) => problem.field !== 'username') && repo.memberUsernameTaken(this.context.db, username)) {
      problems.push(usernameTaken());
    }
    if (problems.every((problem) => problem.field !== 'displayName') && repo.memberNameTaken(this.context.db, input.displayName)) {
      problems.push(nameTaken());
    }
    if (problems.length > 0) validation(problems);
    const passwordHash = await hashPassword(input.password);
    return repo.insertMember(this.context.db, {
      id: randomUUID(), displayName: input.displayName.trim(), role: input.role, securityLevel: (input.securityLevel ?? 0) as SecurityLevel,
      credentials: { username, passwordHash },
    });
  }

  /**
   * Replaces the username, display name, role, security level and active flag. A new username, role or level or a
   * deactivation ends the member's sessions in the same transaction (AUTH-4, MEM-7). Of a member another service
   * manages, only the active flag may change (IAM-8). `previous` is the member as they were.
   */
  replace(id: string, input: MemberChange): { member: AdminMember; previous: AdminMember; changed: string[] } {
    const current = this.get(id);
    const local = current.authSource === LOCAL;
    const username = input.username === undefined ? current.username : local ? normalizeMemberUsername(input.username) : input.username;
    const next = {
      username,
      displayName: local ? input.displayName.trim() : input.displayName, role: input.role,
      securityLevel: (input.securityLevel ?? current.securityLevel) as SecurityLevel, isActive: input.isActive,
    };
    const changed = (['username', 'displayName', 'role', 'securityLevel', 'isActive'] as const).filter((key) => current[key] !== next[key]);
    if (changed.some((key) => key !== 'isActive')) requireLocal(this.app, current);
    if (local) {
      const problems = errorsOf(changed.includes('username') ? memberUsernameError(username) : null, displayNameError(input.displayName));
      if (problems.every((problem) => problem.field !== 'username') && changed.includes('username') && repo.memberUsernameTaken(this.context.db, username, current.id)) {
        problems.push(usernameTaken());
      }
      if (problems.every((problem) => problem.field !== 'displayName') && changed.includes('displayName') && repo.memberNameTaken(this.context.db, next.displayName, current.id)) {
        problems.push(nameTaken());
      }
      if (problems.length > 0) validation(problems);
    }
    const member = this.context.db.transaction(() => {
      if (changed.includes('username')) repo.updateMemberUsername(this.context.db, current.id, username);
      const updated = repo.updateMember(this.context.db, current.id, next);
      const ends = (['username', 'role', 'securityLevel'] as const).some((key) => changed.includes(key)) || !next.isActive;
      if (ends) repo.deleteMemberSessions(this.context.db, current.id);
      return updated;
    })();
    return { member, previous: current, changed };
  }

  /** Sets a local member's password and ends their sessions (AUTH-4). */
  async setPassword(id: string, password: string): Promise<AdminMember> {
    const member = this.get(id);
    requireLocal(this.app, member);
    const problems = errorsOf(newPasswordError(password));
    if (problems.length > 0) validation(problems);
    const passwordHash = await hashPassword(password);
    this.context.db.transaction(() => {
      repo.updateMemberPassword(this.context.db, member.id, passwordHash);
      repo.deleteMemberSessions(this.context.db, member.id);
    })();
    return this.get(member.id);
  }

  /** Deletes a member with their sessions and drafts. What becomes of what they made is in the app's own tables (MEM-7). */
  delete(id: string): AdminMember {
    const member = this.get(id);
    this.context.db.transaction(() => {
      deleteDraftsBy(this.context.db, member.id);
      repo.deleteMember(this.context.db, member.id);
    })();
    return member;
  }

  /** Signs a member out on every device without deactivating them (MEM-11). Not a data write. */
  logout(id: string): { member: AdminMember; ended: number } {
    const member = this.get(id);
    return { member, ended: repo.deleteMemberSessions(this.context.db, member.id) };
  }
}
