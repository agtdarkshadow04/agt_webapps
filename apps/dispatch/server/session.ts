/** The members' cookie sessions (MEM-4). The Admin's are the core's. */
import type { FastifyReply, FastifyRequest } from 'fastify';
import { isSecureRequest, plausibleToken, tokenHash } from '@agt/core/server/session';
import type { AppContext } from './context';

/** The member session cookie (NAME-2, MEM-4): the Admin cookie's attributes, its own name. */
export const MEMBER_SESSION_COOKIE = 'agt_dispatch_member_session';

/** Sets the member cookie; its `Max-Age` matches the session's expiry (MEM-11). */
export function setMemberCookie(context: AppContext, request: FastifyRequest, reply: FastifyReply, token: string, expiresAt: Date): void {
  reply.setCookie(MEMBER_SESSION_COOKIE, token, {
    httpOnly: true, sameSite: 'strict', secure: isSecureRequest(context, request), path: '/', expires: expiresAt,
    maxAge: Math.max(0, Math.floor((expiresAt.getTime() - Date.now()) / 1000)),
  });
}

/** The member token the request carries, when it could be one the server issued. */
export function memberToken(request: FastifyRequest): string | null {
  const token = request.cookies?.[MEMBER_SESSION_COOKIE];
  return plausibleToken(token) ? token : null;
}

export function clearMemberCookie(context: AppContext, request: FastifyRequest, reply: FastifyReply): void {
  reply.clearCookie(MEMBER_SESSION_COOKIE, { path: '/', httpOnly: true, sameSite: 'strict', secure: isSecureRequest(context, request) });
}

/** The hash of the request's member token, or null. */
export function memberTokenHash(request: FastifyRequest): string | null {
  const token = request.cookies?.[MEMBER_SESSION_COOKIE];
  return plausibleToken(token) ? tokenHash(token) : null;
}
