/** The members' cookie sessions (MEM-4) and how the authentication hook looks up the member of a request (MEM-5). */
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { AdminMember } from '../lib/members';
import { setAudit } from './audit';
import type { MemberAuthentication } from './authentication';
import { cookieName } from './config';
import type { CoreContext } from './context';
import { HttpError } from './http';
import { MemberAuthService } from './members';
import type { MembersApp, SignedIn } from './members';
import { isSecureRequest, plausibleToken, tokenHash } from './session';

declare module 'fastify' {
  interface FastifyRequest {
    /** The signed-in member on member routes (MEM-5). */
    member?: AdminMember;
    /** On viewer routes: the signed-in member, or null for a visitor. */
    viewer?: AdminMember | null;
  }
}

/** The name of the member session cookie (NAME-2, MEM-4). */
export const memberCookie = (context: CoreContext): string => cookieName(context.config.app, 'member_session');

const attributes = (context: CoreContext, request: FastifyRequest) =>
  ({ httpOnly: true, sameSite: 'strict', secure: isSecureRequest(context, request), path: '/' }) as const;

/** Sets the member cookie; its `Max-Age` matches the session's expiry (MEM-11). */
function setMemberCookie(context: CoreContext, request: FastifyRequest, reply: FastifyReply, token: string, expiresAt: Date): void {
  reply.setCookie(memberCookie(context), token, {
    ...attributes(context, request), expires: expiresAt, maxAge: Math.max(0, Math.floor((expiresAt.getTime() - Date.now()) / 1000)),
  });
}

export const clearMemberCookie = (context: CoreContext, request: FastifyRequest, reply: FastifyReply): void => {
  reply.clearCookie(memberCookie(context), attributes(context, request));
};

/** The member token the request carries, when it could be one the server issued. */
function memberToken(context: CoreContext, request: FastifyRequest): string | null {
  const token = request.cookies?.[memberCookie(context)];
  return plausibleToken(token) ? token : null;
}

/** The hash of the request's member token, or null. */
export function memberTokenHash(context: CoreContext, request: FastifyRequest): string | null {
  const token = memberToken(context, request);
  return token === null ? null : tokenHash(token);
}

/** Answers a sign-in, whichever way: sets the cookie, names the member in the audit entry (LOG-10), returns them. */
export function answerSignIn(context: CoreContext, request: FastifyRequest, reply: FastifyReply, signedIn: SignedIn): AdminMember {
  setMemberCookie(context, request, reply, signedIn.token, signedIn.expiresAt);
  setAudit(request, { actorType: 'member', actor: signedIn.member.username });
  // MEM-11, LOG-14: the audit entry may say that Remember me was chosen, never the expiry.
  if (signedIn.remembered) setAudit(request, { details: { rememberMe: true } });
  return signedIn.member;
}

/**
 * On `member` routes the member cookie is required. On `viewer` routes it counts if it is valid and is never renewed; a
 * wrong or ended one is not an error there: the reader just reads as a visitor.
 */
export const memberAuthentication = <Context extends CoreContext>(app: MembersApp<Context>, context: Context): MemberAuthentication =>
  (auth, request, reply) => {
    const members = new MemberAuthService(app, context);
    if (auth === 'viewer') {
      request.viewer = members.session(memberTokenHash(context, request));
      if (request.viewer) setAudit(request, { actorType: 'member', actor: request.viewer.username });
      return;
    }
    const token = memberToken(context, request);
    const found = members.authenticate(token === null ? null : tokenHash(token));
    if (!found) throw new HttpError(401, 'unauthorized', 'Sign in to continue.');
    request.member = found.member;
    // MEM-11: a renewed remembered session sends its cookie again with the new Max-Age; the token stays the same.
    if (found.renewedUntil && token) setMemberCookie(context, request, reply, token, found.renewedUntil);
    setAudit(request, { actorType: 'member', actor: found.member.username });
  };
