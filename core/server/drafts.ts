/**
 * Drafts: a member's own copy of what they are writing, which saves itself as they type. Nobody else sees one, not even the
 * Admin. The app's own write puts it into the content, and ends it with `finishDraft()` in the same transaction.
 */
import { Type } from '@sinclair/typebox';
import type { Static, TObject } from '@sinclair/typebox';
import type { FastifyRequest } from 'fastify';
import type { DraftContent, DraftItem, DraftTarget } from '../lib/drafts';
import { roleOrder } from '../lib/members';
import type { AdminMember, MemberRole } from '../lib/members';
import { isUuidV4 } from '../lib/validation';
import { setAudit } from './audit';
import type { CoreContext } from './context';
import { HttpError } from './http';
import * as repo from './repository/drafts';
import { route } from './route';
import type { RouteDefinition } from './route';
import { NoContent, Nullable, Timestamp, Uuid } from './schemas';

/** What an app with drafts tells the core. It also calls `deleteDraftsOf()` when it deletes content. */
export interface DraftsDefinition<Context extends CoreContext = CoreContext, Content extends TObject = TObject> {
  /** The least role that writes. */
  role: MemberRole;
  /**
   * The form of the page where members write, with its `title`. A draft may be incomplete, so the rules of the fields wait until it is saved.
   * No field is null: a request makes an empty text of it.
   */
  content: Content;
  /** The uploads that the content shows. */
  images: (content: Static<Content>) => string[];
  /** Whether the member may change this content now. */
  mayChange: (context: Context, member: AdminMember, targetId: string) => boolean;
  /** The address of the page where the member goes on writing. */
  url: (draft: { id: string; targetId: string | null }) => string;
}

/** Gives `images` the type of the content. */
export const defineDrafts = <Context extends CoreContext, Content extends TObject>(drafts: DraftsDefinition<Context, Content>) =>
  drafts as unknown as DraftsDefinition<Context>;

const closed = { additionalProperties: false } as const;
const Version = Type.Integer({ minimum: 1 });
/** For the app's own write, as an optional `draft`: the one that `finishDraft()` ends. */
export const DraftRefSchema = Type.Object({ id: Type.String({ maxLength: 64 }), version: Version },
  { ...closed, description: 'The draft that this comes from, which ends with it unless it has been saved since.' });
const TargetSchema = Type.Object({ id: Type.String({ maxLength: 64 }), version: Version },
  { ...closed, description: 'The content that it changes, and the version of it that the member began with.' });
const itemFields = { id: Uuid, version: Version, target: Nullable(TargetSchema), title: Type.String(), updatedAt: Timestamp };
const ItemSchema = Type.Object(itemFields);
const IdParams = Type.Object({ id: Type.String({ maxLength: 64 }) }, closed);

interface DraftsApp<Context extends CoreContext> { drafts: DraftsDefinition<Context>; roles: readonly MemberRole[] }

export function draftRoutes<Context extends CoreContext>({ drafts, roles }: DraftsApp<Context>, context: Context): RouteDefinition[] {
  const roleAtLeast = roleOrder(roles);
  const writer = ({ member }: FastifyRequest): AdminMember => {
    if (!roleAtLeast(member!.role, drafts.role)) throw new HttpError(403, 'forbidden', 'Your role does not write.');
    return member!;
  };
  const found = (id: string, { id: memberId }: AdminMember) => {
    const draft = isUuidV4(id) ? repo.getDraft(context.db, id, memberId) : null;
    if (!draft) throw new HttpError(404, 'not_found', 'Draft not found.');
    return draft;
  };
  const changed = () => new HttpError(409, 'draft_changed', 'This draft was changed in another window.');
  /** Without the title: what is in a draft is its writer's business alone. */
  const audited = (request: FastifyRequest, id: string) => setAudit(request, { targetType: repo.DRAFT, targetId: id });
  const written = (body: unknown): repo.DraftInput => {
    const { content, target = null } = body as { content: DraftContent; target?: DraftTarget };
    return { content, target, images: drafts.images(content) };
  };
  const Written = { content: drafts.content, target: Type.Optional(TargetSchema) };
  const Saved = Type.Object({ draft: ItemSchema });

  return [
    route({
      method: 'GET', url: '/api/member/drafts', auth: 'member', writesData: false,
      operationId: 'listDrafts', tag: 'drafts', summary: 'Lists the caller\'s own drafts, the latest first.',
      schema: {
        querystring: Type.Object({ targetId: Type.Optional(Type.String({ maxLength: 64, description: 'Only the one that changes this content.' })) }, closed),
        response: { 200: Type.Object({ items: Type.Array(ItemSchema) }) },
      },
      handler: async (request) => ({ items: repo.listDrafts(context.db, writer(request).id, request.query.targetId) }),
    }),

    route({
      method: 'GET', url: '/api/member/drafts/:id', auth: 'member', writesData: false,
      operationId: 'getDraft', tag: 'drafts', summary: 'Returns one of the caller\'s own drafts with what is in it.',
      schema: { params: IdParams, response: { 200: Type.Object({ ...itemFields, content: drafts.content }) } },
      handler: async (request) => found(request.params.id, writer(request)),
    }),

    route({
      method: 'POST', url: '/api/member/drafts', auth: 'member', writesData: true,
      operationId: 'createDraft', tag: 'drafts', summary: 'Keeps what the caller is writing, for them alone.',
      description: 'A member has one draft for each content (`409 draft_changed`), and any number of new ones.',
      schema: { body: Type.Object(Written, closed), response: { 201: Saved } },
      handler: async (request, reply) => {
        const member = writer(request);
        const input = written(request.body);
        if (input.target && !(isUuidV4(input.target.id) && drafts.mayChange(context, member, input.target.id))) {
          throw new HttpError(404, 'not_found', 'There is nothing here that you may change.');
        }
        const draft = context.db.transaction((): DraftItem | null => repo.insertDraft(context.db, member.id, input))();
        if (!draft) throw changed();
        audited(request, draft.id);
        return reply.status(201).send({ draft });
      },
    }),

    route({
      method: 'PUT', url: '/api/member/drafts/:id', auth: 'member', writesData: true,
      operationId: 'replaceDraft', tag: 'drafts', summary: 'Replaces one of the caller\'s own drafts at the version it was read at.',
      schema: { params: IdParams, body: Type.Object({ ...Written, version: Version }, closed), response: { 200: Saved } },
      handler: async (request) => {
        const member = writer(request);
        const before = found(request.params.id, member);
        audited(request, before.id);
        const input = written(request.body);
        if (before.target?.id !== input.target?.id) throw new HttpError(400, 'invalid_request', 'A draft stays with what it changes.');
        const draft = context.db.transaction(() => repo.updateDraft(context.db, before, request.body.version, member.id, input))();
        if (!draft) throw changed();
        return { draft };
      },
    }),

    route({
      method: 'DELETE', url: '/api/member/drafts/:id', auth: 'member', writesData: true,
      operationId: 'discardDraft', tag: 'drafts', summary: 'Deletes one of the caller\'s own drafts.',
      schema: { params: IdParams, response: { 204: NoContent } },
      handler: async (request, reply) => {
        const member = writer(request);
        const { id } = found(request.params.id, member);
        audited(request, id);
        context.db.transaction(() => repo.deleteDraft(context.db, id, member.id))();
        return reply.status(204).send(null);
      },
    }),
  ];
}
