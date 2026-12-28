/**
 * How Dispatch looks up the member of a request for the core's authentication hook (AUTH-9, MEM-5):
 * - on `member` routes the member cookie is required;
 * - on `viewer` routes (reading articles, #7, and their images, #9) it counts if it is valid, never renewed. A wrong or
 *   ended cookie is not an error there: the reader just reads as a visitor, at level 0.
 * One cookie never grants the other, and a request carrying both is judged by the route's entry alone. Handlers read
 * `request.member` or `request.viewer` and never inspect cookies.
 */
import type { AdminMember } from '../src/lib/api';
import { setAudit } from '@agt/core/server/audit';
import type { MemberAuthentication } from '@agt/core/server/authentication';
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

export const memberAuthentication = (context: AppContext): MemberAuthentication => (auth, request, reply) => {
  if (auth === 'viewer') {
    // The session is looked up without renewing it, and a visitor reads level 0. A route that needs a member
    // checks `request.viewer` itself.
    request.viewer = new MemberAuthService(context).session(memberTokenHash(request));
    if (request.viewer) setAudit(request, { actorType: 'member', actor: request.viewer.username });
    return;
  }
  const token = memberToken(request);
  const found = new MemberAuthService(context).authenticate(token === null ? null : tokenHash(token));
  if (!found) throw new HttpError(401, 'unauthorized', 'Sign in to continue.');
  const { member, renewedUntil } = found;
  request.member = member;
  // MEM-11: a renewed remembered session sends its cookie again with the new Max-Age; the token stays the same.
  if (renewedUntil && token) setMemberCookie(context, request, reply, token, renewedUntil);
  // LOG-10: member requests name the member.
  setAudit(request, { actorType: 'member', actor: member.username });
};
