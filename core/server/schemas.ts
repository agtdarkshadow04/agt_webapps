/** The small schemas many routes share. */
import { Type } from '@sinclair/typebox';
import type { TSchema } from '@sinclair/typebox';

export const Nullable = <T extends TSchema>(schema: T) => Type.Union([schema, Type.Null()]);
export const Uuid = Type.String({ format: 'uuid', description: 'Lowercase RFC 9562 version 4 UUID.' });
export const Timestamp = Type.String({ description: 'ISO 8601 UTC timestamp ending in Z.' });
/** The body of a `204` answer. */
export const NoContent = Type.Null({ description: 'No content.' });
