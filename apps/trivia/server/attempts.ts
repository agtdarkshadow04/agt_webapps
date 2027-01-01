/**
 * Signed quizzes. Every quiz the server draws comes with a token: an HMAC over an ID, the category, the length, the questions in
 * their order and the expiry. Drawing one stores nothing, and a member's result with the token has to answer exactly those questions,
 * once.
 */
import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { isUuidV4 } from '@agt/core/lib/validation';
import { HttpError } from '@agt/core/server/http';
import type { Db } from '@agt/core/server/sqlite';
import type { QuizAttempt, QuizLength } from '../src/lib/api';
import { ATTEMPT_KEY_NAME, readKey } from './keys';

/** How long a drawn quiz can be saved. */
export const ATTEMPT_TTL_MS = 24 * 60 * 60 * 1000;
const TOKEN_VERSION = 'v1';

/** What a token proves: the attempt and the quiz that was drawn for it. */
export interface AttemptClaims {
  attemptId: string;
  categoryId: string;
  length: QuizLength;
  /** SHA-256 of the drawn question IDs in order, and how many there were. */
  questionsDigest: string;
  questionCount: number;
  /** Milliseconds since the epoch. */
  expiresAt: number;
}

const base64url = (value: Buffer | string) => Buffer.from(value).toString('base64url');

/** The digest of question IDs in the order they were drawn or answered. */
export function questionsDigest(questionIds: readonly string[]) {
  return createHash('sha256').update(questionIds.map((id) => id.toLowerCase()).join('\n')).digest('base64url');
}

function sign(db: Db, payload: string) {
  return createHmac('sha256', readKey(db, ATTEMPT_KEY_NAME)).update(`${TOKEN_VERSION}.${payload}`).digest();
}


/** A new attempt for a drawn quiz. */
export function issueAttempt(db: Db, quiz: { categoryId: string; length: QuizLength; questionIds: readonly string[] }, now = new Date()): QuizAttempt {
  const claims: AttemptClaims = {
    attemptId: randomUUID(),
    categoryId: quiz.categoryId,
    length: quiz.length,
    questionsDigest: questionsDigest(quiz.questionIds),
    questionCount: quiz.questionIds.length,
    expiresAt: now.getTime() + ATTEMPT_TTL_MS,
  };
  const payload = base64url(JSON.stringify(claims));
  return {
    id: claims.attemptId,
    token: `${TOKEN_VERSION}.${payload}.${base64url(sign(db, payload))}`,
    expiresAt: new Date(claims.expiresAt).toISOString(),
  };
}

function isClaims(value: unknown): value is AttemptClaims {
  if (typeof value !== 'object' || value === null) return false;
  const claims = value as Record<string, unknown>;
  return typeof claims.attemptId === 'string' && isUuidV4(claims.attemptId) && typeof claims.categoryId === 'string' && isUuidV4(claims.categoryId)
    && (claims.length === 'short' || claims.length === 'long' || claims.length === 'all')
    && typeof claims.questionsDigest === 'string' && Number.isInteger(claims.questionCount)
    && Number.isInteger(claims.expiresAt);
}

/**
 * The claims of a token this server signed, or why it cannot be used: `invalid`
 * for anything malformed, tampered with or signed with another key, `expired`
 * after `ATTEMPT_TTL_MS`.
 */
export function verifyAttempt(db: Db, token: string, now = new Date()): { claims: AttemptClaims } | { problem: 'invalid' | 'expired' } {
  const [version, payload, signature, ...rest] = token.split('.');
  if (version !== TOKEN_VERSION || !payload || !signature || rest.length) return { problem: 'invalid' };
  const expected = sign(db, payload);
  const given = Buffer.from(signature, 'base64url');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return { problem: 'invalid' };
  let claims: unknown;
  try {
    claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return { problem: 'invalid' };
  }
  if (!isClaims(claims)) return { problem: 'invalid' };
  if (now.getTime() > claims.expiresAt) return { problem: 'expired' };
  return { claims };
}

/** The claims of a token, or the error of a request with one that cannot be used. */
export function requireAttempt(db: Db, token: string, now: Date): AttemptClaims {
  const verified = verifyAttempt(db, token, now);
  if ('claims' in verified) return verified.claims;
  throw new HttpError(400, 'attempt_invalid', verified.problem === 'expired'
    ? 'The quiz was drawn more than a day ago; start it again.'
    : 'The attempt token was not issued by this server.', undefined, { reason: verified.problem });
}
