/**
 * The captcha of visitors who submit an event: ALTCHA, a proof of work that this server gives and checks by itself. Its key
 * is made at startup, or after a restore whose data has none, and never in a request.
 */
import { randomBytes } from 'node:crypto';
import { createChallenge } from 'altcha-lib';
import type { Challenge } from 'altcha-lib';
import { deriveKey } from 'altcha-lib/algorithms/sha';
import { verify } from 'altcha-lib/frameworks/shared';
import { getSecret, setSecret } from '@agt/core/server/repository/secrets';
import type { Db } from '@agt/core/server/sqlite';
import type { AppContext } from './context';
import { markCaptchaUsed } from './repository/submissions';

const KEY = 'altcha_hmac_key';

export function ensureCaptchaKey(db: Db): void {
  if (getSecret(db, KEY) === null) setSecret(db, KEY, randomBytes(32).toString('hex'));
}

function keyOf({ db }: AppContext): string {
  const key = getSecret(db, KEY);
  if (key === null) throw new Error('The key of the captcha is missing. It is made at startup.');
  return key;
}

export const newCaptcha = (context: AppContext): Promise<Challenge> => createChallenge({
  algorithm: 'SHA-256', cost: context.config.altcha.cost, deriveKey, hmacSignatureSecret: keyOf(context),
  expiresAt: Math.floor(Date.now() / 1000) + context.config.altcha.challengeTtlSeconds,
});

/** Whether the captcha is solved, not expired, and used for the first time. It is used up then. */
export async function useCaptcha(context: AppContext, solution: string | undefined): Promise<boolean> {
  const expiresAt = new Date(Date.now() + context.config.altcha.challengeTtlSeconds * 1000).toISOString();
  const { error } = await verify(solution, deriveKey, keyOf(context), undefined, {
    get: () => false, set: () => undefined, setIfAbsent: (id: string) => markCaptchaUsed(context.db, id, expiresAt),
  });
  return error === null;
}
