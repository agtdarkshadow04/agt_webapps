/** The members' schemas, with an app's own roles, and with security levels if it has them (MEM-6, MEM-7). */
import { Type } from '@sinclair/typebox';
import type { TInteger, TLiteral, TOptional, TProperties, TString } from '@sinclair/typebox';
import { LOCAL } from '../lib/members';
import type { MemberRole } from '../lib/members';
import type { CoreContext } from './context';
import type { MembersDefinition } from './members';
import { Nullable, Timestamp, Uuid } from './schemas';

const SecurityLevelSchema = Type.Integer({
  minimum: 0, maximum: 5, description: 'AGT security level (MEM-2): the member reads content at this level or below.',
});

/** Part of every sign-in's body. */
export const RememberMeSchema = Type.Optional(Type.Boolean({
  default: false, description: 'Stay signed in on this device (MEM-11); treated as false while `session.rememberMe` is off.',
}));

const Password = Type.String({ maxLength: 1024 });
const DisplayName = Type.String({ maxLength: 256, description: '1–42 characters, unique ignoring case.' });
const closed = { additionalProperties: false } as const;

export const MemberLoginSchema = Type.Object({ username: Type.String({ maxLength: 256 }), password: Password, rememberMe: RememberMeSchema }, closed);

export const MemberLogoutSchema = Type.Object({
  allDevices: Type.Optional(Type.Boolean({ description: 'End every session of the member, the current one included (MEM-11).' })),
}, closed);

export const MemberPasswordChangeSchema = Type.Object({ currentPassword: Password, password: Password }, closed);
export const MemberPasswordSchema = Type.Object({ password: Password }, closed);

export const MemberListQuery = Type.Object({
  limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 200, default: 50 })),
  cursor: Type.Optional(Type.String({ maxLength: 512 })),
  q: Type.Optional(Type.String({ maxLength: 100, description: 'Searches usernames and display names.' })),
}, closed);

/** One of a few texts known only when the app is built, so TypeBox cannot infer its type. */
const oneOf = (values: readonly string[], description: string): unknown => Type.Union(values.map((value) => Type.Literal(value)), { description });

/** An app's roles as a schema. */
export const roleSchema = (roles: readonly MemberRole[]) => oneOf(roles, `${roles.join(' < ')} (MEM-1).`) as TLiteral<MemberRole>;

export function memberSchemas<Context extends CoreContext>({ roles, securityLevels, signInMethods = [] }: MembersDefinition<Context>) {
  const role = roleSchema(roles);
  /** Typed as always there: an app without levels never reads it, and its document has no trace of it. */
  const level = (securityLevels ? { securityLevel: SecurityLevelSchema } : {}) as { securityLevel: typeof SecurityLevelSchema };
  const optionalLevel = (securityLevels ? { securityLevel: Type.Optional(SecurityLevelSchema) } : {}) as { securityLevel: TOptional<TInteger> };
  const session = {
    id: Uuid,
    username: Type.String({ description: 'A local member\'s username; any other member\'s display name (MEM-6).' }),
    displayName: Type.String(),
    role,
    ...level,
    authSource: oneOf([LOCAL, ...signInMethods.map(({ source }) => source)], 'How the member signs in.') as TString,
  };
  const extra: TProperties = Object.fromEntries(signInMethods.flatMap(({ adminFields }) =>
    Object.entries(adminFields?.schema ?? {}).map(([name, schema]) => [name, Nullable(schema)])));
  const Admin = Type.Object({ ...session, isActive: Type.Boolean(), ...extra, createdAt: Timestamp, updatedAt: Timestamp },
    { description: 'A member as the Admin sees them (MEM-7).' });
  return {
    Session: Type.Object(session, { description: 'The signed-in member.' }),
    Admin,
    Page: Type.Object({ items: Type.Array(Admin), nextCursor: Nullable(Type.String()) }),
    Create: Type.Object({ username: Type.String({ maxLength: 256 }), displayName: DisplayName, role, ...optionalLevel, password: Password }, closed),
    Replace: Type.Object({
      username: Type.Optional(Type.String({ maxLength: 256, description: 'A local member\'s new username. Without it, the username stays.' })),
      displayName: Type.String({ maxLength: 256 }), role, ...level, isActive: Type.Boolean(),
    }, closed),
  };
}
