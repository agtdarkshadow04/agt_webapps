/** AGT sign-in as a way to sign in (IAM-6 to IAM-8): its route, its status, and what it keeps about its members. */
import { setAudit } from '@agt/core/server/audit';
import { HttpError } from '@agt/core/server/http';
import { answerSignIn } from '@agt/core/server/memberSession';
import { memberSchemas } from '@agt/core/server/memberSchemas';
import { MemberAuthService } from '@agt/core/server/members';
import type { MembersApp, SignInMethod } from '@agt/core/server/members';
import { route } from '@agt/core/server/route';
import type { RouteDefinition } from '@agt/core/server/route';
import { Type } from '@sinclair/typebox';
import { errorsOf } from '@agt/core/lib/validation';
import { iamCredentialError } from '../src/lib/validation';
import type { AppContext } from './context';
import { IamClient, iamDisabled, iamStatus, iamUnavailable } from './iam';
import type { IamTraveller, IamVerifier } from './iam';
import { agtAccount, agtMemberId, saveAgtAccount } from './repository';
import { IamLoginSchema, IamStatusSchema } from './schemas';

declare module 'fastify' {
  interface FastifyRequest {
    /** What AGT IAM answered, from the route's `prepare` step (IAM-6). */
    iamTraveller?: IamTraveller;
  }
}

export const AGT_SIGN_IN: SignInMethod<AppContext> = {
  source: 'agt_iam',
  available: (context) => iamStatus(context).available,
  managedElsewhere: () => new HttpError(409, 'managed_by_iam', 'AGT IAM manages this member\'s name, password, role and security level.'),
  adminFields: {
    schema: {
      agtTravellerId: Type.String({ description: 'AGT members only: their AGT traveller ID (IAM-7).' }),
      iamPermission: Type.String({ description: 'AGT members only: their AGT IAM tier at the last sign-in.' }),
    },
    read: (db, memberId) => {
      const account = agtAccount(db, memberId);
      return account ? { agtTravellerId: account.travellerId, iamPermission: account.permission } : {};
    },
  },
};

/** IAM-6 steps 1 and 2: the shared rules first, then AGT IAM's word. */
export async function verifyTraveller(context: AppContext, travellerName: string, password: string, iam: IamVerifier): Promise<IamTraveller> {
  // The shared rule (FE-6): 1–42 code points, no control characters; never trimmed.
  const problems = errorsOf(iamCredentialError(travellerName, 'travellerName'), iamCredentialError(password, 'password'));
  if (problems.length > 0) throw new HttpError(400, 'validation_failed', problems[0].message, problems);
  const status = iamStatus(context);
  if (!status.enabled) throw iamDisabled();
  if (!status.available) throw iamUnavailable();
  return iam.verify(travellerName, password);
}

export function iamRoutes(app: MembersApp<AppContext>, context: AppContext): RouteDefinition[] {
  const members = new MemberAuthService(app, context);
  return [
    route({
      // The first sign-in creates the member; every sign-in refreshes their name, tier and role (IAM-6, IAM-7).
      method: 'POST', url: '/api/member/iam/login', auth: 'none', csrf: true, writesData: true, rateLimit: 'login',
      operationId: 'memberIamLogin', tag: 'auth',
      summary: 'Signs a member in with their AGT account through AGT IAM and sets the member session cookie.',
      description: '`403 iam_disabled` while `iam.enabled` is off, `503 iam_unavailable` while it is on but not configured. '
        + 'The first sign-in creates the member; each sign-in sets their role from their AGT IAM tier (`iam.roleMap`).',
      // AGT IAM is asked before the data write and outside the write lock (IAM-6 step 2, BAK-8).
      prepare: async (request) => {
        const body = request.body as { travellerName: string; password: string };
        const log = {
          error: (message: string) => request.log.error({ source: 'auth' }, message),
          warn: (message: string) => request.log.warn({ source: 'auth' }, message),
        };
        request.iamTraveller = await verifyTraveller(context, body.travellerName, body.password, new IamClient(context, log));
      },
      schema: { body: IamLoginSchema, response: { 200: memberSchemas(app.members).Session } },
      handler: async (request, reply) => {
        const traveller = request.iamTraveller!;
        // The Admin may have turned it off while AGT IAM was answering.
        if (!iamStatus(context).available) throw iamUnavailable();
        const signedIn = members.completeSignIn({
          source: AGT_SIGN_IN.source, memberId: agtMemberId(context.db, traveller.travellerId), displayName: traveller.travellerName,
          role: traveller.role, securityLevel: traveller.securityLevel, maxSeconds: traveller.expiresInSeconds,
        }, (memberId) => saveAgtAccount(context.db, memberId, traveller.travellerId, traveller.permission), request.body.rememberMe);
        // LOG-14: "AGT sign-in" and nothing more (IAM-6), plus Remember me when chosen (MEM-11).
        setAudit(request, { details: { method: 'AGT sign-in' } });
        return answerSignIn(context, request, reply, signedIn);
      },
    }),

    route({
      method: 'GET', url: '/api/admin/iam', auth: 'admin', writesData: false,
      operationId: 'getIamStatus', tag: 'members',
      summary: 'Returns AGT sign-in\'s status: whether it is on, available, and what is missing (IAM-1).',
      schema: { response: { 200: IamStatusSchema } },
      handler: async () => iamStatus(context),
    }),
  ];
}
