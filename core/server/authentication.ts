/**
 * The one authentication hook (AUTH-9). A route's mode comes from its path. The core decides the Admin's routes,
 * before the app is asked, so an app can add modes of its own but never open an admin route:
 * - `/api/admin/*` (except the Admin's sign-in) needs the Admin's session cookie;
 * - for every other route the app names one of its own modes, or null for none.
 * Every state-changing request to a route with a mode needs the CSRF header (SEC-5).
 */
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { CoreContext } from './context';
import { HttpError } from './http';
import { hasValidSession, requireCsrfHeader } from './session';

export const ADMIN_LOGIN_ROUTE = '/api/admin/login';

export interface AppAuthentication<Mode extends string> {
  /** The app's mode of a route that is not the Admin's, or null when it needs neither a session nor the CSRF header. */
  mode: (route: string) => Mode | null;
  /** Checks a request in the app's mode: puts who is signed in on the request, or throws `401`. */
  authenticate: (mode: Mode, request: FastifyRequest, reply: FastifyReply) => void | Promise<void>;
}

const isWrite = (request: FastifyRequest) => request.method !== 'GET' && request.method !== 'HEAD';

export function registerAuthentication<Mode extends string>(app: FastifyInstance, context: CoreContext, own: AppAuthentication<Mode>): void {
  app.addHook('onRequest', async (request, reply) => {
    const route = request.routeOptions.url ?? request.url.split('?')[0];
    // The Admin's sign-in checks its own CSRF header and credentials.
    if (route === ADMIN_LOGIN_ROUTE) return;
    if (route.startsWith('/api/admin/')) {
      if (isWrite(request)) requireCsrfHeader(request);
      if (!hasValidSession(context, request)) throw new HttpError(401, 'unauthorized', 'Sign in as the admin to continue.');
      return;
    }
    const mode = own.mode(route);
    if (mode === null) return;
    if (isWrite(request)) requireCsrfHeader(request);
    await own.authenticate(mode, request, reply);
  });
}
