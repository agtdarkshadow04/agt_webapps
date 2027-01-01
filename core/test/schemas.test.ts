import assert from 'node:assert/strict';
import { it } from 'node:test';
import { Type } from '@sinclair/typebox';
import { Value } from '@sinclair/typebox/value';
import Fastify from 'fastify';
import { Nullable } from '../server/schemas';

it('keeps null, 0, false and an empty text apart, in a request and in an answer', async () => {
  const Body = Type.Object({
    count: Nullable(Type.Integer({ minimum: 0 })), text: Nullable(Type.String()), isTrue: Nullable(Type.Boolean()), part: Nullable(Type.Object({ size: Type.Number() })),
  });
  const app = Fastify();
  app.post('/', { schema: { body: Body, response: { 200: Body } } }, async (request) => request.body as never);
  for (const payload of [
    { count: null, text: null, isTrue: null, part: null },
    { count: 0, text: '', isTrue: false, part: { size: 0 } },
  ]) assert.deepEqual((await app.inject({ method: 'POST', url: '/', payload })).json(), payload);
  assert.equal((await app.inject({ method: 'POST', url: '/', payload: { count: -1, text: null, isTrue: null, part: null } })).statusCode, 400);
  await app.close();

  // TypeBox's own check, for what comes in no body, says the same.
  const Part = Type.Object({ count: Nullable(Type.Integer({ minimum: 0 })), text: Type.Optional(Nullable(Type.String())) });
  assert.deepEqual([{ count: null, text: null }, { count: 0 }, { count: -1 }, { count: '0' }, {}].map((value) => Value.Check(Part, value)), [true, true, false, false, false]);
});
