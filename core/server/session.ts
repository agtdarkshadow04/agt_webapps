/** The Admin's cookie sessions (AUTH-8), the CSRF header (SEC-5) and the recovery session of a failed restore (BAK-11). */
import { createHash, randomBytes } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type {} from '@fastify/cookie';
import { cookieName } from './config';
import type { CoreContext } from './context';
import type { RecoverySession } from './dataWrite';
import { HttpError } from './http';
import { createSession, deleteSession, getAdmin, sessionExpiry, sessionValid } from './repository/admin';

/** The name of the Admin's session cookie (NAME-2, AUTH-8). */
export const sessionCookie = (context: CoreContext): string => cookieName(context.config.app, 'session');
export const CSRF_HEADER = 'x-agt-request';

export const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');

export function isSecureRequest(context: CoreContext, request: FastifyRequest): boolean {
  const mode = context.config.secureCookie;
  return mode === 'auto' ? request.protocol === 'https' : mode;
}

export function startSession(context: CoreContext, request: FastifyRequest, reply: FastifyReply): void {
  const token = randomBytes(32).toString('base64url');
  const expires = createSession(context.db, tokenHash(token), context.config.sessionTtlHours);
  reply.setCookie(sessionCookie(context), token, {
    httpOnly: true,
    sameSite: 'strict',
    secure: isSecureRequest(context, request),
    path: '/',
    expires: new Date(expires),
  });
}

export function endSession(context: CoreContext, request: FastifyRequest, reply: FastifyReply): void {
  const token = request.cookies[sessionCookie(context)];
  if (token) {
    try {
      deleteSession(context.db, tokenHash(token));
    } catch {
      // The database may have been replaced by a restore.
    }
  }
  reply.clearCookie(sessionCookie(context), { path: '/', httpOnly: true, sameSite: 'strict', secure: isSecureRequest(context, request) });
}

function requestTokenHash(context: CoreContext, request: FastifyRequest): string | null {
  const token = request.cookies?.[sessionCookie(context)];
  return token ? tokenHash(token) : null;
}

/**
 * While a restore is failed, only the recovery session is valid, and the session table of the half-restored data is
 * never consulted (BAK-11). Otherwise the session must exist and not have expired.
 */
export function hasValidSession(context: CoreContext, request: FastifyRequest): boolean {
  const hash = requestTokenHash(context, request);
  if (context.operation.state === 'restore_failed') return context.operation.isRecoverySession(hash);
  return hash !== null && sessionValid(context.db, hash);
}

/** The Admin's name when the request carries a valid session of theirs, for the audit log (LOG-10). */
export function signedInAdmin(context: CoreContext, request: FastifyRequest): string | null {
  return request.cookies?.[sessionCookie(context)] && hasValidSession(context, request) ? getAdmin(context.db)?.username ?? null : null;
}

/** The caller's session as a recovery session, recorded when their restore starts (BAK-11). */
export function recoverySessionOf(context: CoreContext, request: FastifyRequest): RecoverySession | null {
  const hash = requestTokenHash(context, request);
  if (hash === null) return null;
  const expires = sessionExpiry(context.db, hash);
  const admin = getAdmin(context.db);
  return expires && admin ? { tokenHash: hash, username: admin.username, expiresAt: Date.parse(expires) } : null;
}

/** The only requests admitted while a restore is failed: the recovery session's session check and restores. */
export function isRecoveryRequest(context: CoreContext, request: FastifyRequest): boolean {
  const route = `${request.method} ${request.routeOptions.url ?? ''}`;
  if (route !== 'GET /api/admin/session' && route !== 'POST /api/admin/restore') return false;
  return context.operation.isRecoverySession(requestTokenHash(context, request));
}

/**
 * State-changing admin/setup requests must carry a custom header. Browsers
 * cannot add it cross-origin without a CORS preflight (which this server never
 * approves); together with SameSite=Strict cookies this blocks CSRF.
 */
export function requireCsrfHeader(request: FastifyRequest): void {
  if (request.headers[CSRF_HEADER] !== '1') {
    throw new HttpError(403, 'csrf', `Missing ${CSRF_HEADER} header.`);
  }
}

/** A token the server could have issued: 32 random bytes as base64url. Anything else is not looked up. */
export const plausibleToken = (token: string | undefined): token is string => typeof token === 'string' && /^[A-Za-z0-9_-]{43}$/.test(token);
