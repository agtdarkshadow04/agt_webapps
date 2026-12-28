/**
 * Dispatch's own modes of the core's authentication hook (AUTH-9, MEM-5), which handles the Admin's routes itself:
 * - `/api/member/*`: the member cookie only, except the two sign-in routes, which need only the CSRF header;
 * - `/api/articles*` (#7): `viewer`, the member cookie if a valid one is sent (never renewed), else a visitor, who
 *   reads level 0. A wrong or ended cookie is not an error there: the reader just reads as a visitor. The image
 *   route `/uploads/:name` (#9) is a viewer route too.
 * One cookie never grants the other, and a request carrying both is judged by the route's mode alone. Handlers read
 * `request.member` and never inspect cookies.
 */
import type { AdminMember } from '../src/lib/api';
import { setAudit } from '@agt/core/server/audit';
import type { AppAuthentication } from '@agt/core/server/authentication';
import type { AppContext } from './context';
import { HttpError } from '@agt/core/server/http';
import { MemberAuthService } from './members';
import { tokenHash } from '@agt/core/server/session';
import { memberToken, memberTokenHash, setMemberCookie } from './session';

declare module 'fastify' {
  interface FastifyRequest {
    /** The signed-in member on member routes (MEM-5). */
    member?: AdminMember;
    /** On viewer routes: the signed-in member, or null for a visitor (#7). */
    viewer?: AdminMember | null;
  }
}

/** Member routes that need only the CSRF header: the sign-ins (MEM-6, IAM-6). */
const MEMBER_SIGN_IN_ROUTES = new Set(['/api/member/login', '/api/member/iam/login']);

/** The image route (#9, SEC-9): `viewer`, so it never reads the Admin cookie and never answers `401` (MEM-5). */
export const UPLOAD_ROUTE = '/uploads/:name';

export type AuthMode = 'csrf' | 'member' | 'viewer';

/** The mode of a route that is not the Admin's, or null when it needs none. */
export function authMode(route: string): AuthMode | null {
  if (MEMBER_SIGN_IN_ROUTES.has(route)) return 'csrf';
  if (route.startsWith('/api/member/')) return 'member';
  if (route === '/api/articles' || route.startsWith('/api/articles/') || route.startsWith('/api/authors/') || route === UPLOAD_ROUTE) return 'viewer';
  return null;
}

export const memberAuthentication = (context: AppContext): AppAuthentication<AuthMode> => ({
  mode: authMode,
  authenticate: (mode, request, reply) => {
    if (mode === 'viewer') {
      // The session is looked up without renewing it, and a visitor reads level 0. A route that needs a member
      // checks `request.viewer` itself.
      request.viewer = new MemberAuthService(context).session(memberTokenHash(request));
      if (request.viewer) setAudit(request, { actorType: 'member', actor: request.viewer.username });
    }
    if (mode === 'member') {
      const token = memberToken(request);
      const found = new MemberAuthService(context).authenticate(token === null ? null : tokenHash(token));
      if (!found) throw new HttpError(401, 'unauthorized', 'Sign in to continue.');
      const { member, renewedUntil } = found;
      request.member = member;
      // MEM-11: a renewed remembered session sends its cookie again with the new Max-Age; the token stays the same.
      if (renewedUntil && token) setMemberCookie(context, request, reply, token, renewedUntil);
      // LOG-10: member requests name the member.
      setAudit(request, { actorType: 'member', actor: member.username });
    }
  },
});
