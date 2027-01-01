/** The small schemas many routes share. */
import { Kind, Type, TypeRegistry } from '@sinclair/typebox';
import type { TNull, TSchema, TUnion } from '@sinclair/typebox';
import { Value } from '@sinclair/typebox/value';

/** The value of a `Nullable()` schema that is not null, for TypeBox's own check, which knows no list of types. */
const Plain = Symbol('Plain');
TypeRegistry.Set<TSchema & { [Plain]: TSchema }>('PlainOrNull', (schema, value) => value === null || Value.Check(schema[Plain], value));

/**
 * The schema or null. A plain value and null are one list of types: as two alternatives, the check of a request would try the
 * first one and make a 0 or an empty text of null.
 */
export const Nullable = <T extends TSchema>(schema: T) => (
  ['integer', 'number', 'string', 'boolean'].includes(schema.type as string) && !schema.enum
    ? { ...schema, [Kind]: 'PlainOrNull', [Plain]: schema, type: [schema.type as string, 'null'] } : Type.Union([schema, Type.Null()])
) as unknown as TUnion<[T, TNull]>;
export const Uuid = Type.String({ format: 'uuid', description: 'Lowercase RFC 9562 version 4 UUID.' });
export const Timestamp = Type.String({ description: 'ISO 8601 UTC timestamp ending in Z.' });
/** The body of a `204` answer. */
export const NoContent = Type.Null({ description: 'No content.' });
/** Something about a field that blocks nothing (API-2), or what is wrong with it. */
export const NoticeSchema = Type.Object({
  field: Type.String(),
  code: Type.String(),
  message: Type.String(),
  params: Type.Optional(Type.Record(Type.String(), Type.Union([Type.String(), Type.Number(), Type.Boolean()]))),
});

const Params = Type.Record(Type.String(), Type.Union([Type.String(), Type.Number(), Type.Boolean()]));
const codeList = (codes: readonly string[]) => codes.map((code) => `\`${code}\``).join(', ');

/** The schemas of an app's errors (API-6), whose descriptions name every code the app can send. */
export function errorSchemas(codes: { errors: readonly string[]; fields: readonly string[] }) {
  /** What is wrong with one field, also used for `notices` (API-2). */
  const FieldErrorSchema = Type.Object({
    field: Type.String({ description: 'The request property; dotted for nested ones (`links.2`).' }),
    code: Type.String({ description: `Field code: ${codeList(codes.fields)}. Clients translate it (I18N-6).` }),
    message: Type.String({ description: 'English text; clients show it only for a code they do not know.' }),
    params: Type.Optional(Params),
  }, { description: 'Field error or notice.' });
  const ErrorBodySchema = Type.Object({
    error: Type.String({ description: `Stable snake_case error code: ${codeList(codes.errors)}. Clients translate it (I18N-6).` }),
    message: Type.String({ description: 'English, human-readable message; clients show it only for a code they do not know.' }),
    fields: Type.Optional(Type.Array(FieldErrorSchema, { description: 'Per-field errors, for `validation_failed`.' })),
    params: Type.Optional(Type.Record(Type.String(), Type.Union([Type.String(), Type.Number(), Type.Boolean()]), {
      description: 'Values the translated text needs: `{ retryAfterSeconds }` for `rate_limited` and `maintenance` (with a '
        + '`Retry-After` header), `{ maxBytes }` for `file_too_large` and `field_too_large`, `{ key }` for `defined_in_config`, `{ app }` for `app_access_denied`.',
    })),
  }, { description: 'Error response.' });
  /** For `AppDefinition.errorResponses`. */
  return { FieldErrorSchema, errorResponses: { default: ErrorBodySchema } };
}
