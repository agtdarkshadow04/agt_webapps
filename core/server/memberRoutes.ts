/** The members' own routes (MEM-6) and those of the Admin's Members tab (MEM-7), the same in every app with members. */
import { Type } from '@sinclair/typebox';
import type { TSchema } from '@sinclair/typebox';
import { setAudit } from './audit';
import type { CoreContext } from './context';
import {
  MemberListQuery, MemberLoginSchema, MemberLogoutSchema, MemberPasswordChangeSchema, MemberPasswordSchema, memberSchemas,
} from './memberSchemas';
import { answerSignIn, clearMemberCookie, memberTokenHash } from './memberSession';
import { AdminMemberService, MemberAuthService } from './members';
import type { MembersApp } from './members';
import { route } from './route';
import type { RouteDefinition } from './route';
import { NoContent, NoticeSchema } from './schemas';

const MemberIdParams = Type.Object({ id: Type.String({ maxLength: 64 }) }, { additionalProperties: false });
const result = <Member extends TSchema>(member: Member) => Type.Object({ member, notices: Type.Array(NoticeSchema) });

export function memberRoutes<Context extends CoreContext>(app: MembersApp<Context>, context: Context): RouteDefinition[] {
  const { Session, Admin, Page, Create, Replace } = memberSchemas(app.members);
  const members = new MemberAuthService(app, context);
  const accounts = new AdminMemberService(app, context);
  /** The level in an audit entry, where the app has levels. */
  const levelOf = (securityLevel: number) => (app.members.securityLevels ? { securityLevel } : {});

  return [
    route({
      method: 'POST', url: '/api/member/login', auth: 'none', csrf: true, writesData: false, rateLimit: 'login',
      operationId: 'memberLogin', tag: 'auth',
      summary: 'Signs a local member in and sets the member session cookie.',
      schema: { body: MemberLoginSchema, response: { 200: Session } },
      handler: async (request, reply) => {
        const { username, password, rememberMe } = request.body;
        return answerSignIn(context, request, reply, await members.login(username, password, request.log, rememberMe));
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
        members.logout(memberTokenHash(context, request), allDevices);
        if (allDevices) setAudit(request, { details: { allDevices: true } });
        clearMemberCookie(context, request, reply);
        return reply.status(204).send(null);
      },
    }),

    route({
      method: 'GET', url: '/api/member/session', auth: 'member', writesData: false,
      operationId: 'getMemberSession', tag: 'auth',
      summary: 'Returns the signed-in member.',
      schema: { response: { 200: Session } },
      handler: async (request) => request.member!,
    }),

    route({
      method: 'POST', url: '/api/member/password', auth: 'member', writesData: true, rateLimit: 'login',
      operationId: 'changeMemberPassword', tag: 'auth',
      summary: 'Changes a local member\'s own password and ends their other sessions; the current one stays.',
      description: 'Needs the current password. Refused with `409` for a member who signs in with another account: their password is there.',
      schema: { body: MemberPasswordChangeSchema, response: { 200: Session } },
      handler: async (request) => {
        const member = await members
          .changePassword(request.member!, memberTokenHash(context, request)!, request.body.currentPassword, request.body.password, request.log);
        setAudit(request, { targetType: 'member', targetId: member.id });
        return member;
      },
    }),

    route({
      method: 'GET', url: '/api/admin/members', auth: 'admin', writesData: false,
      operationId: 'listMembers', tag: 'members',
      summary: 'Lists member accounts, newest first, a page at a time.',
      schema: { querystring: MemberListQuery, response: { 200: Page } },
      handler: async (request) => accounts.list(request.query),
    }),

    route({
      method: 'POST', url: '/api/admin/members', auth: 'admin', writesData: true,
      operationId: 'createMember', tag: 'members',
      summary: 'Creates a local member account.',
      schema: { body: Create, response: { 201: result(Admin) } },
      handler: async (request, reply) => {
        const member = await accounts.create(request.body);
        setAudit(request, {
          targetType: 'member', targetId: member.id, details: { username: member.username, role: member.role, ...levelOf(member.securityLevel) },
        });
        return reply.status(201).send({ member: accounts.view(member), notices: [] });
      },
    }),

    route({
      method: 'PUT', url: '/api/admin/members/:id', auth: 'admin', writesData: true,
      operationId: 'replaceMember', tag: 'members',
      summary: 'Replaces what the Admin sets about a member: their username, display name, role and whether they are active.',
      description: 'A new username, a change of what the member may do, or a deactivation signs them out everywhere (AUTH-4, MEM-7). Of a member who '
        + 'signs in with another account only `isActive` may change (`409` otherwise).',
      schema: { params: MemberIdParams, body: Replace, response: { 200: result(Admin) } },
      handler: async (request) => {
        const { member, previous, changed } = accounts.replace(request.params.id, request.body);
        // LOG-14: the changed field names, the old and new username, the new role and level, never the display name.
        setAudit(request, {
          targetType: 'member', targetId: member.id,
          details: {
            username: member.username, changed,
            ...(changed.includes('username') ? { previousUsername: previous.username } : {}),
            ...(changed.includes('role') ? { role: member.role } : {}),
            ...(changed.includes('securityLevel') ? levelOf(member.securityLevel) : {}),
          },
        });
        return { member: accounts.view(member), notices: [] };
      },
    }),

    route({
      method: 'POST', url: '/api/admin/members/:id/password', auth: 'admin', writesData: true,
      operationId: 'setMemberPassword', tag: 'members',
      summary: 'Sets a local member\'s password and signs them out everywhere.',
      schema: { params: MemberIdParams, body: MemberPasswordSchema, response: { 200: Admin } },
      handler: async (request) => {
        const member = await accounts.setPassword(request.params.id, request.body.password);
        setAudit(request, { targetType: 'member', targetId: member.id, details: { username: member.username } });
        return accounts.view(member);
      },
    }),

    route({
      method: 'DELETE', url: '/api/admin/members/:id', auth: 'admin', writesData: true,
      operationId: 'deleteMember', tag: 'members',
      summary: 'Deletes a member account and their sessions.',
      schema: { params: MemberIdParams, response: { 204: NoContent } },
      handler: async (request, reply) => {
        const member = accounts.delete(request.params.id);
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
        const { member, ended } = accounts.logout(request.params.id);
        setAudit(request, { targetType: 'member', targetId: member.id, details: { username: member.username, sessions: ended } });
        return reply.status(204).send(null);
      },
    }),
  ];
}
