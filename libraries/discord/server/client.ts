/**
 * The only code of the library that makes an outbound request (DSC-2): no redirects, a timeout, a limit on what is read
 * of the answer, and no retries (the sender retries).
 */
import { checkDiscordWebhookUrl } from './config';

/** The most of Discord's answer that is read. */
export const DISCORD_MAX_RESPONSE_BYTES = 64 * 1024;

/** What a send did: `ok`, or a reason code (never a response body or the URL), with Discord's wait on `429`. */
export type SendResult = { ok: true } | { ok: false; reason: string; retryAfterSeconds?: number };

class TooLarge extends Error {}

async function readText(response: Response): Promise<string> {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > DISCORD_MAX_RESPONSE_BYTES) {
      await reader.cancel();
      throw new TooLarge();
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/** Discord's wait on `429`, in seconds (1–3600): `retry_after` in the body, else `Retry-After`, else 60 (DSC-4). */
function retryAfter(text: string, header: string | null): number {
  let seconds = Number.NaN;
  try {
    const body = JSON.parse(text) as { retry_after?: unknown };
    if (typeof body.retry_after === 'number') seconds = body.retry_after;
  } catch { /* not JSON */ }
  if (!Number.isFinite(seconds) && header && /^\d+(\.\d+)?$/.test(header.trim())) seconds = Number(header.trim());
  if (!Number.isFinite(seconds)) seconds = 60;
  return Math.min(3600, Math.max(1, Math.ceil(seconds)));
}

const isTimeout = (error: unknown) => error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');

/** Posts to one webhook. */
export class DiscordClient {
  constructor(
    private readonly webhookUrl: string,
    private readonly timeoutSeconds: number,
  ) {}

  async send(payload: Record<string, unknown>): Promise<SendResult> {
    if (!checkDiscordWebhookUrl(this.webhookUrl)) return { ok: false, reason: 'network' };
    let response: Response;
    let text: string;
    try {
      response = await fetch(this.webhookUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(payload),
        redirect: 'error',
        credentials: 'omit',
        signal: AbortSignal.timeout(this.timeoutSeconds * 1000),
      });
      text = await readText(response);
    } catch (error) {
      if (isTimeout(error)) return { ok: false, reason: 'timeout' };
      // A redirect, a refused connection or an answer over the limit (TooLarge): none of them is Discord's message.
      return { ok: false, reason: 'network' };
    }
    if (response.status >= 200 && response.status < 300) return { ok: true };
    if (response.status === 429) return { ok: false, reason: 'rate_limited', retryAfterSeconds: retryAfter(text, response.headers.get('retry-after')) };
    return { ok: false, reason: `http_${response.status}` };
  }
}

