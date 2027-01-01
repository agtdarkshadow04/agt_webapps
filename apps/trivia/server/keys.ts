/** The app's own keys, in `app_secrets`. */
import { randomBytes } from 'node:crypto';
import { getSecret, setSecret } from '@agt/core/server/repository/secrets';
import type { Db } from '@agt/core/server/sqlite';

/** Signs quizzes. */
export const ATTEMPT_KEY_NAME = 'quiz_attempt_key';
/** Draws the Daily Challenge: nobody can work out tomorrow's questions without it. */
export const DAILY_KEY_NAME = 'daily_challenge_key';

/** Creates each key that the database does not have: when the server starts, and after a restore. */
export function ensureKeys(db: Db): void {
  for (const name of [ATTEMPT_KEY_NAME, DAILY_KEY_NAME]) {
    if (getSecret(db, name) === null) setSecret(db, name, randomBytes(32).toString('base64url'));
  }
}

export function readKey(db: Db, name: string): Buffer {
  const key = getSecret(db, name);
  // ensureKeys() runs before the server listens and after every restore.
  if (!key) throw new Error(`The key ${name} is missing from app_secrets.`);
  return Buffer.from(key, 'base64url');
}
