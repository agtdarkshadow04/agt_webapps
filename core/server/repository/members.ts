/**
 * The SQL of member accounts and their sessions (SRV-4). Writing a member is a data write (BAK-8); session rows are not,
 * so the session functions do not call `assertDataWrite()`. Callers validate and normalize input first.
 */
import { LOCAL } from '../../lib/members';
import type { AdminMember, MemberRole, SecurityLevel } from '../../lib/members';
import { nameKey } from '../../lib/validation';
import { assertDataWrite } from '../dataWrite';
import type { Db } from '../sqlite';

const now = () => new Date().toISOString();

interface MemberRow {
  id: string;
  auth_source: string;
  username: string | null;
  display_name: string;
  password_hash: string | null;
  role: MemberRole;
  security_level: SecurityLevel;
  is_active: number;
  created_at: string;
  updated_at: string;
}

const toMember = (row: MemberRow): AdminMember => ({
  id: row.id,
  // MEM-6: a member without a username has the display name there too.
  username: row.username ?? row.display_name,
  displayName: row.display_name,
  role: row.role,
  securityLevel: row.security_level,
  authSource: row.auth_source,
  isActive: row.is_active === 1,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

export function getMember(db: Db, id: string): AdminMember | null {
  const row = db.prepare('SELECT * FROM members WHERE id = ?').get(id) as MemberRow | undefined;
  return row ? toMember(row) : null;
}

export const memberCount = (db: Db): number => (db.prepare('SELECT count(*) AS n FROM members').get() as { n: number }).n;

/** Whether another member (any but `exceptId`) has this username. */
export function memberUsernameTaken(db: Db, username: string, exceptId?: string): boolean {
  return db.prepare('SELECT 1 FROM members WHERE username = ? AND id <> ?').get(username, exceptId ?? '') !== undefined;
}

/** Whether another member (any but `exceptId`) has this display name, ignoring case. */
export function memberNameTaken(db: Db, displayName: string, exceptId?: string): boolean {
  return db.prepare('SELECT 1 FROM members WHERE name_key = ? AND id <> ?').get(nameKey(displayName), exceptId ?? '') !== undefined;
}

/** A local member's account and password hash, by username (stored lowercase) or ID, active or not. */
export function localMemberCredentials(db: Db, by: { username: string } | { id: string }): { member: AdminMember; passwordHash: string } | null {
  const [column, value] = 'username' in by ? ['username', by.username] : ['id', by.id];
  const row = db.prepare(`SELECT * FROM members WHERE ${column} = ? AND auth_source = '${LOCAL}'`).get(value) as MemberRow | undefined;
  return row ? { member: toMember(row), passwordHash: row.password_hash! } : null;
}

export interface MemberPagePosition { createdAt: string; id: string }

/** One page of members, newest first, the ID breaking ties (API-8). `search` matches usernames and display names. */
export function listMembers(db: Db, options: { limit: number; after: MemberPagePosition | null; search: string }):
  { members: AdminMember[]; more: boolean } {
  const conditions: string[] = [];
  const values: (string | number)[] = [];
  if (options.after) {
    conditions.push('(created_at < ? OR (created_at = ? AND id < ?))');
    values.push(options.after.createdAt, options.after.createdAt, options.after.id);
  }
  if (options.search) {
    const pattern = `%${options.search.replace(/[\\%_]/g, (match) => `\\${match}`)}%`;
    conditions.push("(username LIKE ? ESCAPE '\\' OR display_name LIKE ? ESCAPE '\\')");
    values.push(pattern, pattern);
  }
  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db.prepare(`SELECT * FROM members ${where} ORDER BY created_at DESC, id DESC LIMIT ?`).all(...values, options.limit + 1) as MemberRow[];
  return { members: rows.slice(0, options.limit).map(toMember), more: rows.length > options.limit };
}

export interface NewMember {
  id: string;
  displayName: string;
  role: MemberRole;
  securityLevel: SecurityLevel;
  /** A local member's; without it, the member signs in the way `authSource` names. */
  credentials?: { username: string; passwordHash: string };
  authSource?: string;
}

export function insertMember(db: Db, input: NewMember): AdminMember {
  assertDataWrite('insertMember()');
  const at = now();
  db.prepare(`INSERT INTO members (id, auth_source, username, display_name, name_key, password_hash, role, security_level, is_active,
    created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`)
    .run(input.id, input.authSource ?? LOCAL, input.credentials?.username ?? null, input.displayName, nameKey(input.displayName),
      input.credentials?.passwordHash ?? null, input.role, input.securityLevel, at, at);
  return getMember(db, input.id)!;
}

export interface MemberUpdate { displayName: string; role: MemberRole; securityLevel: SecurityLevel; isActive: boolean }

export function updateMember(db: Db, id: string, input: MemberUpdate): AdminMember {
  assertDataWrite('updateMember()');
  db.prepare('UPDATE members SET display_name = ?, name_key = ?, role = ?, security_level = ?, is_active = ?, updated_at = ? WHERE id = ?')
    .run(input.displayName, nameKey(input.displayName), input.role, input.securityLevel, input.isActive ? 1 : 0, now(), id);
  return getMember(db, id)!;
}

/** A new username for a local member; the callers have checked it. */
export function updateMemberUsername(db: Db, id: string, username: string): void {
  assertDataWrite('updateMemberUsername()');
  db.prepare('UPDATE members SET username = ?, updated_at = ? WHERE id = ?').run(username, now(), id);
}

export function updateMemberPassword(db: Db, id: string, passwordHash: string): void {
  assertDataWrite('updateMemberPassword()');
  db.prepare('UPDATE members SET password_hash = ?, updated_at = ? WHERE id = ?').run(passwordHash, now(), id);
}

/** Deletes a member; their sessions go with them (`ON DELETE CASCADE`). */
export function deleteMember(db: Db, id: string): void {
  assertDataWrite('deleteMember()');
  db.prepare('DELETE FROM members WHERE id = ?').run(id);
}

/** Stores a member session (MEM-4, MEM-11) and purges the expired ones. */
export function insertMemberSession(db: Db, tokenHash: string, memberId: string, expiresAt: Date, remembered: boolean): void {
  const at = now();
  db.prepare('DELETE FROM member_sessions WHERE expires_at <= ?').run(at);
  db.prepare('INSERT INTO member_sessions (token_hash, member_id, remembered, expires_at, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(tokenHash, memberId, remembered ? 1 : 0, expiresAt.toISOString(), at);
}

/** The active member of an unexpired session with the session's expiry, or null (MEM-4). */
export function memberForSession(db: Db, tokenHash: string): { member: AdminMember; remembered: boolean; expiresAt: string } | null {
  const row = db.prepare(`SELECT members.*, member_sessions.remembered AS session_remembered, member_sessions.expires_at AS session_expires_at
    FROM member_sessions JOIN members ON members.id = member_sessions.member_id
    WHERE member_sessions.token_hash = ? AND member_sessions.expires_at > ? AND members.is_active = 1`).get(tokenHash, now()) as
    (MemberRow & { session_remembered: number; session_expires_at: string }) | undefined;
  return row ? { member: toMember(row), remembered: row.session_remembered === 1, expiresAt: row.session_expires_at } : null;
}

/** MEM-11: moves a remembered session's expiry (renewal). */
export function setMemberSessionExpiry(db: Db, tokenHash: string, expiresAt: Date): void {
  db.prepare('UPDATE member_sessions SET expires_at = ? WHERE token_hash = ?').run(expiresAt.toISOString(), tokenHash);
}

export function deleteMemberSession(db: Db, tokenHash: string): void {
  db.prepare('DELETE FROM member_sessions WHERE token_hash = ?').run(tokenHash);
}

/** AUTH-4: ends every session of a member, or every one but `except`. Returns how many ended. */
export function deleteMemberSessions(db: Db, memberId: string, except?: string): number {
  return db.prepare('DELETE FROM member_sessions WHERE member_id = ? AND token_hash <> ?').run(memberId, except ?? '').changes;
}

/** Ends the sessions of every member who signs in one way, such as when that way is turned off (IAM-8). */
export function deleteSessionsOfSource(db: Db, authSource: string): void {
  db.prepare('DELETE FROM member_sessions WHERE member_id IN (SELECT id FROM members WHERE auth_source = ?)').run(authSource);
}

/**
 * MEM-11, turning Remember me off: every remembered local session ends at most `ttlHours` from now and is no longer
 * remembered; every other remembered session is deleted, since how long its own service allowed it is not stored.
 */
export function endRememberedSessions(db: Db, ttlHours: number): void {
  const cap = new Date(Date.now() + ttlHours * 3_600_000).toISOString();
  db.prepare(`DELETE FROM member_sessions WHERE remembered = 1
    AND member_id IN (SELECT id FROM members WHERE auth_source <> '${LOCAL}')`).run();
  db.prepare('UPDATE member_sessions SET remembered = 0, expires_at = min(expires_at, ?) WHERE remembered = 1').run(cap);
}

/** MEM-11, lowering `session.rememberMeDays`: every remembered session ends at most `days` from now. */
export function capRememberedSessions(db: Db, days: number): void {
  const cap = new Date(Date.now() + days * 86_400_000).toISOString();
  db.prepare('UPDATE member_sessions SET expires_at = min(expires_at, ?) WHERE remembered = 1').run(cap);
}
