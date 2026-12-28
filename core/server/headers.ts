/** The security and cache headers of every response (SEC-1, SEC-2, SEC-3). */
import type { FastifyInstance, FastifyRequest } from 'fastify';

/**
 * The Content-Security-Policy sent with every response (SEC-1). Scripts may only come from the app itself; images may
 * come from anywhere, because content may show images by URL (SEC-14).
 */
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' https: http: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "media-src 'self'",
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

export const NO_STORE = 'no-store, no-cache, must-revalidate, max-age=0';

/** A page other sites may show in a frame (EMB-1, EMB-2). */
export interface EmbedPage {
  /** Where it is served, such as `/embed`. */
  path: string;
  /** Its built file, such as `embed.html`. It is not served under this name. */
  file: string;
  /** The origins that may frame it: `['*']` for any, `[]` for none. They come from a checked setting. */
  allowedOrigins: readonly string[];
}

/**
 * Only an embed page's own HTML document may be framed, by its allowed origins (EMB-2). Every other response, the
 * embed's scripts, styles and API reads included, keeps SEC-1 and SEC-2.
 */
export function registerHeaders(app: FastifyInstance, embedPages: readonly EmbedPage[]): void {
  const embedPolicies = new Map(embedPages.filter((page) => page.allowedOrigins.length > 0).map((page) =>
    [page.path, CONTENT_SECURITY_POLICY.replace("frame-ancestors 'none'", `frame-ancestors ${page.allowedOrigins.join(' ')}`)]));
  const embedPolicy = (request: FastifyRequest, statusCode: number): string | undefined =>
    statusCode === 200 && (request.method === 'GET' || request.method === 'HEAD')
      ? embedPolicies.get(request.routeOptions.url ?? '') : undefined;

  app.addHook('onSend', async (request, reply, payload) => {
    const framable = embedPolicy(request, reply.statusCode);
    reply.header('Content-Security-Policy', framable ?? CONTENT_SECURITY_POLICY);
    reply.header('X-Content-Type-Options', 'nosniff');
    if (framable) reply.removeHeader('X-Frame-Options');
    else reply.header('X-Frame-Options', 'DENY');
    reply.header('Referrer-Policy', 'strict-origin-when-cross-origin');
    reply.header('Cross-Origin-Opener-Policy', 'same-origin');
    if (!request.url.startsWith('/assets/') && !reply.hasHeader('Cache-Control')) {
      reply.header('Cache-Control', NO_STORE);
      reply.header('Pragma', 'no-cache');
      reply.header('Expires', '0');
    }
    return payload;
  });
}
