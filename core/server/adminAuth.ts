/**
 * The Admin's account over the API: first-run setup (AUTH-5, AUTH-6), signing in and out (AUTH-3), the session and
 * changing the username or the password (AUTH-4).
 */
import { randomBytes } from 'node:crypto';
import { Type } from '@sinclair/typebox';
import type { FastifyRequest } from 'fastify';
import { coreFieldError } from '../lib/errors';
import { setAudit } from './audit';
import { envName } from './config';
import type { CoreContext } from './context';
import { HttpError, isLoopbackAddress } from './http';
import type { FieldError } from './http';
import { ADMIN_LOGIN_ROUTE, route } from './route';
import type { RouteDefinition } from './route';
import { MAX_PASSWORD_LENGTH, MAX_USERNAME_LENGTH, MIN_PASSWORD_LENGTH, checkAdminPassword, hashPassword, secretsEqual } from './passwords';
import { createAdmin, deleteAllSessions, getAdmin, updateAdminPassword, updateAdminUsername } from './repository/admin';
import { CSRF_HEADER, endSession, startSession } from './session';

const SetupStatusSchema = Type.Object({ adminExists: Type.Boolean(), setupPasswordConfigured: Type.Boolean() });
const UsernameSchema = Type.Object({ username: Type.String() });
const SessionSchema = Type.Object({
  username: Type.Union([Type.String(), Type.Null()]),
  setupPasswordStillSet: Type.Boolean({ description: 'True while the setup password is still in the environment.' }),
  csrfHeader: Type.String(),
  version: Type.String({ description: 'The app version (SemVer), as in `package.json`.' }),
});
const usernameRequired = () => coreFieldError('username', 'required', 'The admin username');
const OkSchema = Type.Object({ ok: Type.Literal(true) });

export function adminAuthRoutes(context: CoreContext): RouteDefinition[] {
  const setupVariable = envName(context.config.app, 'SETUP_PASSWORD');
  // SEC-4: the app never encrypts, so warn once per process when credentials arrive over plain HTTP from another host.
  let plainHttpWarned = false;
  const warnPlainHttpCredentials = (request: FastifyRequest) => {
    if (plainHttpWarned || request.protocol !== 'http' || isLoopbackAddress(request.ip)) return;
    plainHttpWarned = true;
    request.server.log.warn({ source: 'security' },
      'Credentials were sent over plain HTTP from another host, unencrypted. Put a TLS-terminating reverse proxy in front of the app (README: TLS and reverse proxies).');
  };
  // Checked when there is no admin, so timing does not tell (AUTH-3).
  const dummyHash = hashPassword(randomBytes(16).toString('hex'));

  /** The signed-in Admin, once their current password is right. */
  const confirmedAdmin = async (request: FastifyRequest, currentPassword: string) => {
    const admin = getAdmin(context.db);
    if (!admin || !(await checkAdminPassword(request.log, currentPassword, admin.password_hash))) {
      throw new HttpError(401, 'invalid_credentials', 'The current password is incorrect.');
    }
    return admin;
  };

  return [
    route({
      method: 'GET', url: '/api/setup/status', auth: 'none', writesData: false,
      operationId: 'getSetupStatus', tag: 'auth',
      summary: 'Tells whether the admin account exists and whether first-run setup is possible.',
      schema: { response: { 200: SetupStatusSchema } },
      handler: async () => ({
        adminExists: getAdmin(context.db) !== null,
        setupPasswordConfigured: Boolean(context.setupPassword),
      }),
    }),

    route({
      method: 'POST', url: '/api/setup', auth: 'none', csrf: true, writesData: true, rateLimit: 'setup',
      operationId: 'setupAdmin', tag: 'auth',
      summary: 'First-run setup: creates the single admin account with the setup password from the environment.',
      schema: {
        response: { 201: UsernameSchema },
        body: Type.Object({
          setupPassword: Type.String({ maxLength: MAX_PASSWORD_LENGTH }),
          username: Type.String({ maxLength: MAX_USERNAME_LENGTH }),
          password: Type.String({ maxLength: MAX_PASSWORD_LENGTH }),
        }, { additionalProperties: false }),
      },
      handler: async (request, reply) => {
        warnPlainHttpCredentials(request);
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
        if (!username) fields.push(usernameRequired());
        if (password.length < MIN_PASSWORD_LENGTH) {
          fields.push(coreFieldError('password', 'too_short', 'The admin password', { min: MIN_PASSWORD_LENGTH }));
        }
        if (secretsEqual(password, context.setupPassword)) {
          fields.push(coreFieldError('password', 'same_as_setup_password', 'The admin password'));
        }
        if (fields.length > 0) throw new HttpError(400, 'validation_failed', fields[0].message, fields);
        if (!createAdmin(context.db, username, await hashPassword(password))) {
          throw new HttpError(410, 'setup_complete', 'The admin account already exists. First-run setup is disabled.');
        }
        // The audit entry records that setup happened. The server log gets only the
        // configuration reminder of AUTH-6, which is not tied to this request.
        setAudit(request, { actorType: 'admin', actor: username, targetType: 'admin' });
        request.server.log.warn({ source: 'config' }, `The admin account now exists. Remove ${setupVariable} from .env and restart.`);
        startSession(context, request, reply);
        return reply.status(201).send({ username });
      },
    }),

    route({
      method: 'POST', url: ADMIN_LOGIN_ROUTE, auth: 'none', csrf: true, writesData: false, rateLimit: 'login',
      operationId: 'login', tag: 'auth',
      summary: 'Signs the admin in and sets the session cookie.',
      schema: {
        body: Type.Object({
          username: Type.String({ maxLength: MAX_USERNAME_LENGTH }),
          password: Type.String({ maxLength: MAX_PASSWORD_LENGTH }),
        }, { additionalProperties: false }),
        response: { 200: UsernameSchema },
      },
      handler: async (request, reply) => {
        const admin = getAdmin(context.db);
        warnPlainHttpCredentials(request);
        const passwordOk = await checkAdminPassword(request.log, request.body.password, admin?.password_hash ?? await dummyHash);
        const usernameOk = admin !== null && secretsEqual(request.body.username.trim(), admin.username);
        if (!admin || !passwordOk || !usernameOk) {
          throw new HttpError(401, 'invalid_credentials', 'The username or password is incorrect.');
        }
        setAudit(request, { actorType: 'admin', actor: admin.username });
        startSession(context, request, reply);
        return { username: admin.username };
      },
    }),

    route({
      method: 'POST', url: '/api/admin/logout', auth: 'admin', writesData: false,
      operationId: 'logout', tag: 'auth',
      summary: 'Ends the current admin session.',
      schema: { response: { 200: OkSchema } },
      handler: async (request, reply) => {
        endSession(context, request, reply);
        return { ok: true as const };
      },
    }),

    route({
      method: 'GET', url: '/api/admin/session', auth: 'admin', writesData: false,
      operationId: 'getSession', tag: 'admin',
      summary: 'Returns the signed-in admin, whether the setup password is still set, and the app version.',
      schema: { response: { 200: SessionSchema } },
      handler: async () => ({
        // While a restore is failed, only the recovery session gets here, and the data is not read (BAK-11).
        username: context.operation.state === 'restore_failed'
          ? context.operation.recovery?.username ?? null
          : getAdmin(context.db)?.username ?? null,
        setupPasswordStillSet: Boolean(context.setupPassword),
        csrfHeader: CSRF_HEADER,
        version: context.version,
      }),
    }),

    route({
      method: 'POST', url: '/api/admin/username', auth: 'admin', writesData: true, rateLimit: 'login',
      operationId: 'changeUsername', tag: 'admin',
      summary: 'Changes the admin username and ends all other sessions.',
      schema: {
        body: Type.Object({
          currentPassword: Type.String({ maxLength: MAX_PASSWORD_LENGTH }),
          username: Type.String({ maxLength: MAX_USERNAME_LENGTH }),
        }, { additionalProperties: false }),
        response: { 200: UsernameSchema },
      },
      handler: async (request, reply) => {
        const admin = await confirmedAdmin(request, request.body.currentPassword);
        const username = request.body.username.trim();
        if (!username) {
          const error = usernameRequired();
          throw new HttpError(400, 'validation_failed', error.message, [error]);
        }
        updateAdminUsername(context.db, username);
        deleteAllSessions(context.db);
        setAudit(request, { targetType: 'admin', details: { username, previousUsername: admin.username } });
        startSession(context, request, reply);
        return { username };
      },
    }),

    route({
      method: 'POST', url: '/api/admin/password', auth: 'admin', writesData: true, rateLimit: 'login',
      operationId: 'changePassword', tag: 'admin',
      summary: 'Changes the admin password and ends all other sessions.',
      schema: {
        body: Type.Object({
          currentPassword: Type.String({ maxLength: MAX_PASSWORD_LENGTH }),
          newPassword: Type.String({ maxLength: MAX_PASSWORD_LENGTH }),
        }, { additionalProperties: false }),
        response: { 200: OkSchema },
      },
      handler: async (request, reply) => {
        await confirmedAdmin(request, request.body.currentPassword);
        if (request.body.newPassword.length < MIN_PASSWORD_LENGTH) {
          const error = coreFieldError('newPassword', 'too_short', 'The new password', { min: MIN_PASSWORD_LENGTH });
          throw new HttpError(400, 'validation_failed', error.message, [error]);
        }
        updateAdminPassword(context.db, await hashPassword(request.body.newPassword));
        deleteAllSessions(context.db);
        setAudit(request, { targetType: 'admin' });
        startSession(context, request, reply);
        return { ok: true as const };
      },
    }),
  ];
}
