/**
 * The one authentication hook (AUTH-9): it checks what a route's entry in the table states, before anything else runs.
 * An `admin` route needs the Admin's session cookie. For a `member` or `viewer` route the app looks up the member.
 * Every write needs the CSRF header (SEC-5), also at an address under `/api/` that has no route.
 */
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { CoreContext } from './context';
import { HttpError } from './http';
import { isWrite } from './route';
import type { RouteAuth, RouteDefinition } from './route';
import { hasValidSession, requireCsrfHeader } from './session';

/**
 * Looks up the member of a request and puts them on it. For `member` it throws `401` without a valid session; for
 * `viewer` a visitor is fine. Only the member cookie counts (MEM-5).
 */
export type MemberAuthentication = (auth: 'member' | 'viewer', request: FastifyRequest, reply: FastifyReply) => void | Promise<void>;

export function registerAuthentication(
  app: FastifyInstance, context: CoreContext, table: readonly RouteDefinition[], authenticateMember?: MemberAuthentication,
): void {
  const open = new Set(table.filter((entry) => entry.auth === 'none').map((entry) => entry.url));
  /** An address without a route answers as its neighbours do, so it does not tell which routes exist. */
  const authOfUnknown = (url: string): RouteAuth => {
    const path = url.split('?')[0];
    if (open.has(path)) return 'none';
    if (path.startsWith('/api/admin/')) return 'admin';
    return authenticateMember && path.startsWith('/api/member/') ? 'member' : 'none';
  };
  app.addHook('onRequest', async (request, reply) => {
    const entry = request.routeOptions.config?.entry;
    const auth = entry?.auth ?? authOfUnknown(request.url);
    if (isWrite(request.method) && (entry || request.url.startsWith('/api/'))) requireCsrfHeader(request);
    if (auth === 'admin') {
      if (!hasValidSession(context, request)) throw new HttpError(401, 'unauthorized', 'Sign in as the admin to continue.');
    } else if (auth !== 'none') {
      if (!authenticateMember) throw new Error('This app has no members.');
      await authenticateMember(auth, request, reply);
    }
  });
}
