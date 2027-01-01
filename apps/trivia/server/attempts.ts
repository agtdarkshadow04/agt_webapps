/**
 * Signed quizzes. Every quiz the server draws comes with a token: an HMAC over an ID, the category, the length, the questions in
 * their order and the expiry. Drawing one stores nothing, and a member's result with the token has to answer exactly those questions,
 * once.
 */
import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { isUuidV4 } from '@agt/core/lib/validation';
import { getSecret, setSecret } from '@agt/core/server/repository/secrets';
import type { Db } from '@agt/core/server/sqlite';
import type { QuizAttempt, QuizLength } from '../src/lib/api';

/** The `app_secrets` name of the key. */
export const ATTEMPT_KEY_NAME = 'quiz_attempt_key';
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

function sign(key: string, payload: string) {
  return createHmac('sha256', Buffer.from(key, 'base64url')).update(`${TOKEN_VERSION}.${payload}`).digest();
}

/** Creates the key unless the database has one: when the server starts, and after a restore. */
export function ensureAttemptKey(db: Db): void {
  if (getSecret(db, ATTEMPT_KEY_NAME) === null) setSecret(db, ATTEMPT_KEY_NAME, randomBytes(32).toString('base64url'));
}

function attemptKey(db: Db) {
  const key = getSecret(db, ATTEMPT_KEY_NAME);
  // ensureAttemptKey() runs before the server listens and after every restore.
  if (!key) throw new Error('The quiz attempt key is missing from app_secrets.');
  return key;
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
    token: `${TOKEN_VERSION}.${payload}.${base64url(sign(attemptKey(db), payload))}`,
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
  const expected = sign(attemptKey(db), payload);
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
