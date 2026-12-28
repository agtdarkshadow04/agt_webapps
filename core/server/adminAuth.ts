/**
 * The Admin's account over the API: first-run setup (AUTH-5, AUTH-6), signing in and out (AUTH-3), the session and
 * the password change (AUTH-4). Register after the rate limiter and the authentication hook.
 */
import { randomBytes } from 'node:crypto';
import type {} from '@fastify/rate-limit';
import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import { Type } from '@sinclair/typebox';
import type { TSchema } from '@sinclair/typebox';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { setAudit } from './audit';
import { ADMIN_LOGIN_ROUTE } from './authentication';
import { envName } from './config';
import type { CoreContext } from './context';
import { HttpError, isLoopbackAddress } from './http';
import type { FieldError } from './http';
import { SECURITY } from './openapi';
import { MAX_PASSWORD_LENGTH, MAX_USERNAME_LENGTH, MIN_PASSWORD_LENGTH, checkAdminPassword, hashPassword, secretsEqual } from './passwords';
import { createAdmin, deleteAllSessions, getAdmin, updateAdminPassword } from './repository/admin';
import { CSRF_HEADER, endSession, requireCsrfHeader, startSession } from './session';

const SetupStatusSchema = Type.Object({ adminExists: Type.Boolean(), setupPasswordConfigured: Type.Boolean() });
const UsernameSchema = Type.Object({ username: Type.String() });
const SessionSchema = Type.Object({
  username: Type.Union([Type.String(), Type.Null()]),
  setupPasswordStillSet: Type.Boolean({ description: 'True while the setup password is still in the environment.' }),
  csrfHeader: Type.String(),
  version: Type.String({ description: 'The app version (SemVer), as in `package.json`.' }),
});
const OkSchema = Type.Object({ ok: Type.Literal(true) });

export interface AdminAuthOptions {
  /** The error responses every route of the app declares (API-11). */
  errorResponses: { default: TSchema };
  /** Builds a field error with the app's English text (API-6). */
  fieldError: (field: string, code: 'required' | 'too_short' | 'same_as_setup_password', label: string, params?: { min: number }) => FieldError;
}

export async function registerAdminAuth(
  fastify: FastifyInstance, context: CoreContext, { errorResponses, fieldError }: AdminAuthOptions,
): Promise<void> {
  const app = fastify.withTypeProvider<TypeBoxTypeProvider>();
  const setupVariable = envName(context.config.app, 'SETUP_PASSWORD');
  const rateLimit = (bucket: 'login' | 'setup') => {
    const { max, windowMinutes } = context.config.rateLimits[bucket];
    return { max, timeWindow: windowMinutes * 60_000 };
  };

  // SEC-4: the app never encrypts, so warn once per process when credentials arrive over plain HTTP from another host.
  let plainHttpWarned = false;
  const warnPlainHttpCredentials = (request: FastifyRequest) => {
    if (plainHttpWarned || request.protocol !== 'http' || isLoopbackAddress(request.ip)) return;
    plainHttpWarned = true;
    app.log.warn({ source: 'security' },
      'Credentials were sent over plain HTTP from another host, unencrypted. Put a TLS-terminating reverse proxy in front of the app (README: TLS and reverse proxies).');
  };

  app.get('/api/setup/status', {
    config: { writesData: false },
    schema: {
      operationId: 'getSetupStatus', tags: ['auth'],
      summary: 'Tells whether the admin account exists and whether first-run setup is possible.',
      security: SECURITY.public,
      response: { 200: SetupStatusSchema, ...errorResponses },
    },
  }, async () => ({
    adminExists: getAdmin(context.db) !== null,
    setupPasswordConfigured: Boolean(context.setupPassword),
  }));

  app.post('/api/setup', {
    config: { rateLimit: rateLimit('setup'), writesData: true },
    schema: {
      operationId: 'setupAdmin', tags: ['auth'],
      summary: 'First-run setup: creates the single admin account with the setup password from the environment.',
      security: SECURITY.csrf,
      response: { 201: UsernameSchema, ...errorResponses },
      body: Type.Object({
        setupPassword: Type.String({ maxLength: MAX_PASSWORD_LENGTH }),
        username: Type.String({ maxLength: MAX_USERNAME_LENGTH }),
        password: Type.String({ maxLength: MAX_PASSWORD_LENGTH }),
      }, { additionalProperties: false }),
    },
  }, async (request, reply) => {
    warnPlainHttpCredentials(request);
    requireCsrfHeader(request);
    if (getAdmin(context.db)) {
      throw new HttpError(410, 'setup_complete', 'The admin account already exists. First-run setup is disabled.');
    }
    if (!context.setupPassword) {
      throw new HttpError(503, 'setup_password_missing',
        `${setupVariable} is not set. Set it in .env and restart to create the admin account.`);
    }
    if (!secretsEqual(request.body.setupPassword, context.setupPassword)) {
      throw new HttpError(401, 'invalid_setup_password', 'The setup password is incorrect.');
    }
    const username = request.body.username.trim();
    const { password } = request.body;
    const fields: FieldError[] = [];
    if (!username) fields.push(fieldError('username', 'required', 'The admin username'));
    if (password.length < MIN_PASSWORD_LENGTH) {
      fields.push(fieldError('password', 'too_short', 'The admin password', { min: MIN_PASSWORD_LENGTH }));
    }
    if (secretsEqual(password, context.setupPassword)) {
      fields.push(fieldError('password', 'same_as_setup_password', 'The admin password'));
    }
    if (fields.length > 0) throw new HttpError(400, 'validation_failed', fields[0].message, fields);
    if (!createAdmin(context.db, username, await hashPassword(password))) {
      throw new HttpError(410, 'setup_complete', 'The admin account already exists. First-run setup is disabled.');
    }
    // The audit entry records that setup happened. The server log gets only the
    // configuration reminder of AUTH-6, which is not tied to this request.
    setAudit(request, { actorType: 'admin', actor: username, targetType: 'admin' });
    app.log.warn({ source: 'config' }, `The admin account now exists. Remove ${setupVariable} from .env and restart.`);
    startSession(context, request, reply);
    return reply.status(201).send({ username });
  });

  const dummyHash = await hashPassword(randomBytes(16).toString('hex'));
  app.post(ADMIN_LOGIN_ROUTE, {
    config: { rateLimit: rateLimit('login'), writesData: false },
    schema: {
      operationId: 'login', tags: ['auth'], summary: 'Signs the admin in and sets the session cookie.',
      security: SECURITY.csrf,
      body: Type.Object({
        username: Type.String({ maxLength: MAX_USERNAME_LENGTH }),
        password: Type.String({ maxLength: MAX_PASSWORD_LENGTH }),
      }, { additionalProperties: false }),
      response: { 200: UsernameSchema, ...errorResponses },
    },
  }, async (request, reply) => {
    requireCsrfHeader(request);
    const admin = getAdmin(context.db);
    warnPlainHttpCredentials(request);
    const passwordOk = await checkAdminPassword(request.log, request.body.password, admin?.password_hash ?? dummyHash);
    const usernameOk = admin !== null && secretsEqual(request.body.username.trim(), admin.username);
    if (!admin || !passwordOk || !usernameOk) {
      throw new HttpError(401, 'invalid_credentials', 'The username or password is incorrect.');
    }
    setAudit(request, { actorType: 'admin', actor: admin.username });
    startSession(context, request, reply);
    return { username: admin.username };
  });

  // Like every admin route except login, logout needs a valid session (AUTH-9), checked by the hook above.
  app.post('/api/admin/logout', {
    config: { writesData: false },
    schema: {
      operationId: 'logout', tags: ['auth'], summary: 'Ends the current admin session.',
      security: SECURITY.adminWrite,
      response: { 200: OkSchema, ...errorResponses },
    },
  }, async (request, reply) => {
    endSession(context, request, reply);
    return { ok: true as const };
  });

  app.get('/api/admin/session', {
    config: { writesData: false },
    schema: {
      operationId: 'getSession', tags: ['admin'],
      summary: 'Returns the signed-in admin, whether the setup password is still set, and the app version.',
      security: SECURITY.adminRead,
      response: { 200: SessionSchema, ...errorResponses },
    },
  }, async () => ({
    // While a restore is failed, only the recovery session gets here, and the data is not read (BAK-11).
    username: context.operation.state === 'restore_failed'
      ? context.operation.recovery?.username ?? null
      : getAdmin(context.db)?.username ?? null,
    setupPasswordStillSet: Boolean(context.setupPassword),
    csrfHeader: CSRF_HEADER,
    version: context.version,
  }));

  app.post('/api/admin/password', {
    schema: {
      operationId: 'changePassword', tags: ['admin'], summary: 'Changes the admin password and ends all other sessions.',
      security: SECURITY.adminWrite,
      body: Type.Object({
        currentPassword: Type.String({ maxLength: MAX_PASSWORD_LENGTH }),
        newPassword: Type.String({ maxLength: MAX_PASSWORD_LENGTH }),
      }, { additionalProperties: false }),
      response: { 200: OkSchema, ...errorResponses },
    },
    config: { rateLimit: rateLimit('login'), writesData: true },
  }, async (request, reply) => {
    const admin = getAdmin(context.db);
    if (!admin || !(await checkAdminPassword(request.log, request.body.currentPassword, admin.password_hash))) {
      throw new HttpError(401, 'invalid_credentials', 'The current password is incorrect.');
    }
    if (request.body.newPassword.length < MIN_PASSWORD_LENGTH) {
      const error = fieldError('newPassword', 'too_short', 'The new password', { min: MIN_PASSWORD_LENGTH });
      throw new HttpError(400, 'validation_failed', error.message, [error]);
    }
    updateAdminPassword(context.db, await hashPassword(request.body.newPassword));
    deleteAllSessions(context.db);
    setAudit(request, { targetType: 'admin' });
    startSession(context, request, reply);
    return { ok: true as const };
  });
}
