/**
 * Member routes (#6, MEM-6, IAM-6) and the Admin's Members tab (MEM-7). The one authentication hook
 * (`server/authentication.ts`) decides who may call each route from its path; handlers read `request.member`.
 */
import type { FastifyReply, FastifyRequest } from 'fastify';
import { Type } from '@sinclair/typebox';
import { setAudit } from '@agt/core/server/audit';
import type { AppContext } from './context';
import { setting } from './context';
import { IamClient, iamStatus } from './iam';
import type { IamTraveller } from './iam';
import { AdminMemberService, MemberAuthService } from './members';
import type { MemberSessionResult } from './members';
import { route } from '@agt/core/server/route';
import type { RouteDefinition } from '@agt/core/server/route';
import { NoContent } from '@agt/core/server/schemas';
import {
  AdminMemberSchema, IamLoginSchema, IamStatusSchema, MemberCreateSchema, MemberListQuery, MemberLoginSchema,
  MemberPageSchema, MemberPasswordChangeSchema, MemberPasswordSchema, MemberReplaceSchema, MemberResultSchema,
  MemberLogoutSchema, MemberSessionSchema,
} from './schemas';
import { toMemberSession } from './repository';
import { clearMemberCookie, memberTokenHash, setMemberCookie } from './session';

declare module 'fastify' {
  interface FastifyRequest {
    /** What AGT IAM answered, from the route's `prepare` step (IAM-6). */
    iamTraveller?: IamTraveller;
  }
}

const MemberIdParams = Type.Object({ id: Type.String({ maxLength: 64 }) }, { additionalProperties: false });

/** Sets the member cookie and names the member in the audit entry (LOG-10). */
function signedIn(context: AppContext, request: FastifyRequest, reply: FastifyReply, result: MemberSessionResult, rememberMe: boolean) {
  setMemberCookie(context, request, reply, result.token, result.expiresAt);
  setAudit(request, { actorType: 'member', actor: result.member.username });
  // MEM-11, LOG-14: the audit entry may say that Remember me was chosen, never the expiry.
  if (rememberMe) setAudit(request, { details: { rememberMe: true } });
  return result.member;
}

export function memberRoutes(context: AppContext): RouteDefinition[] {
  return [
    // ------------------------------------------------------------- the member's own routes (MEM-6)
    route({
      method: 'POST', url: '/api/member/login', auth: 'none', csrf: true, writesData: false, rateLimit: 'login',
      operationId: 'memberLogin', tag: 'auth',
      summary: 'Signs a local member in and sets the member session cookie.',
      schema: { body: MemberLoginSchema, response: { 200: MemberSessionSchema } },
      handler: async (request, reply) => {
        const rememberMe = request.body.rememberMe === true && setting(context, 'session.rememberMe');
        const result = await new MemberAuthService(context).login(request.body.username, request.body.password, request.log, rememberMe);
        return signedIn(context, request, reply, result, rememberMe);
      },
    }),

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
        request.iamTraveller = await new MemberAuthService(context).verifyIam(body.travellerName, body.password, new IamClient(context, log));
      },
      schema: { body: IamLoginSchema, response: { 200: MemberSessionSchema } },
      handler: async (request, reply) => {
        const rememberMe = request.body.rememberMe === true && setting(context, 'session.rememberMe');
        const result = new MemberAuthService(context).completeIamLogin(request.iamTraveller!, rememberMe);
        // LOG-14: "AGT sign-in" and nothing more (IAM-6), plus Remember me when chosen (MEM-11).
        setAudit(request, { details: { method: 'AGT sign-in' } });
        return signedIn(context, request, reply, result, rememberMe);
      },
    }),

    route({
      // Without a body, only the current session ends.
      method: 'POST', url: '/api/member/logout', auth: 'member', writesData: false, bodyOptional: true,
      operationId: 'memberLogout', tag: 'auth',
      summary: 'Ends the member\'s session and clears the member cookie.',
      description: 'With `{ "allDevices": true }`, ends every session of the member, the current one included (MEM-11).',
      schema: { body: MemberLogoutSchema, response: { 204: NoContent } },
      handler: async (request, reply) => {
        const allDevices = request.body?.allDevices === true;
        new MemberAuthService(context).logout(memberTokenHash(request), allDevices);
        if (allDevices) setAudit(request, { details: { allDevices: true } });
        clearMemberCookie(context, request, reply);
        return reply.status(204).send(null);
      },
    }),

    route({
      method: 'GET', url: '/api/member/session', auth: 'member', writesData: false,
      operationId: 'getMemberSession', tag: 'auth',
      summary: 'Returns the signed-in member.',
      schema: { response: { 200: MemberSessionSchema } },
      handler: async (request) => toMemberSession(request.member!),
    }),

    route({
      method: 'POST', url: '/api/member/password', auth: 'member', writesData: true, rateLimit: 'login',
      operationId: 'changeMemberPassword', tag: 'auth',
      summary: 'Changes a local member\'s own password and ends their other sessions; the current one stays.',
      description: 'Needs the current password. An AGT member gets `409 managed_by_iam`: their password is their AGT account\'s.',
      schema: { body: MemberPasswordChangeSchema, response: { 200: MemberSessionSchema } },
      handler: async (request) => {
        const member = await new MemberAuthService(context)
          .changePassword(request.member!, memberTokenHash(request)!, request.body.currentPassword, request.body.password, request.log);
        setAudit(request, { targetType: 'member', targetId: member.id });
        return toMemberSession(member);
      },
    }),

    // ------------------------------------------------------------- the Admin's Members tab (MEM-7)
    route({
      method: 'GET', url: '/api/admin/members', auth: 'admin', writesData: false,
      operationId: 'listMembers', tag: 'members',
      summary: 'Lists member accounts, newest first, a page at a time.',
      schema: { querystring: MemberListQuery, response: { 200: MemberPageSchema } },
      handler: async (request) => new AdminMemberService(context).list(request.query),
    }),

    route({
      method: 'POST', url: '/api/admin/members', auth: 'admin', writesData: true,
      operationId: 'createMember', tag: 'members',
      summary: 'Creates a local member account.',
      schema: { body: MemberCreateSchema, response: { 201: MemberResultSchema } },
      handler: async (request, reply) => {
        const member = await new AdminMemberService(context).create(request.body);
        setAudit(request, {
          targetType: 'member', targetId: member.id, details: { username: member.username, role: member.role, securityLevel: member.securityLevel },
        });
        return reply.status(201).send({ member, notices: [] });
      },
    }),

    route({
      method: 'PUT', url: '/api/admin/members/:id', auth: 'admin', writesData: true,
      operationId: 'replaceMember', tag: 'members',
      summary: 'Replaces a member\'s display name, role, security level and active flag.',
      description: 'A role or security level change or a deactivation signs the member out everywhere (AUTH-4, MEM-7). For an '
        + 'AGT member only `isActive` may change (`409 managed_by_iam`).',
      schema: { params: MemberIdParams, body: MemberReplaceSchema, response: { 200: MemberResultSchema } },
      handler: async (request) => {
        const { member, changed } = new AdminMemberService(context).replace(request.params.id, request.body);
        // LOG-14: the changed field names, the new role and level, never the display name.
        setAudit(request, {
          targetType: 'member', targetId: member.id,
          details: {
            username: member.username, changed,
            ...(changed.includes('role') ? { role: member.role } : {}),
            ...(changed.includes('securityLevel') ? { securityLevel: member.securityLevel } : {}),
          },
        });
        return { member, notices: [] };
      },
    }),

    route({
      method: 'POST', url: '/api/admin/members/:id/password', auth: 'admin', writesData: true,
      operationId: 'setMemberPassword', tag: 'members',
      summary: 'Sets a local member\'s password and signs them out everywhere.',
      schema: { params: MemberIdParams, body: MemberPasswordSchema, response: { 200: AdminMemberSchema } },
      handler: async (request) => {
        const member = await new AdminMemberService(context).setPassword(request.params.id, request.body.password);
        setAudit(request, { targetType: 'member', targetId: member.id, details: { username: member.username } });
        return member;
      },
    }),

    route({
      method: 'DELETE', url: '/api/admin/members/:id', auth: 'admin', writesData: true,
      operationId: 'deleteMember', tag: 'members',
      summary: 'Deletes a member account and their sessions; their articles keep their name as text.',
      schema: { params: MemberIdParams, response: { 204: NoContent } },
      handler: async (request, reply) => {
        const member = new AdminMemberService(context).delete(request.params.id);
        setAudit(request, { targetType: 'member', targetId: member.id, details: { username: member.username } });
        return reply.status(204).send(null);
      },
    }),

    route({
      method: 'POST', url: '/api/admin/members/:id/logout', auth: 'admin', writesData: false,
      operationId: 'logoutMember', tag: 'members',
      summary: 'Signs a member out on every device without deactivating them (MEM-11).',
      schema: { params: MemberIdParams, response: { 204: NoContent } },
      handler: async (request, reply) => {
        const { member, ended } = new AdminMemberService(context).logout(request.params.id);
        setAudit(request, { targetType: 'member', targetId: member.id, details: { username: member.username, sessions: ended } });
        return reply.status(204).send(null);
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
