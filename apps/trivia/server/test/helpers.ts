/** The app's test server, with the core's helpers and the game's content. */
import assert from 'node:assert/strict';
import type { MemberRole } from '@agt/core/lib/members';
import { asOperationOwner } from '@agt/core/server/dataWrite';
import type { MemberInput, TestServer as CoreTestServer, TestServerOptions } from '@agt/core/testing/server';
import * as testing from '@agt/core/testing/server';
import type { CategoryInput } from '../../src/lib/categories';
import { APP } from '../app';
import type { AppContext } from '../context';
import { insertCategory } from '../repository/categories';
import { insertQuestion } from '../repository/questions';
import type { NewQuestion } from '../repository/questions';

export { CSRF, PNG, memberCookie, multipart, setupAdmin } from '@agt/core/testing/server';

export type TestServer = CoreTestServer<AppContext>;

export const createTestServer = (options: TestServerOptions<AppContext> = {}): Promise<TestServer> =>
  testing.createTestServer(APP, { ...options, own: { iamApiKey: null, ...options.own } });

/** Creates a local member: an Editor, unless overridden. */
export const createMember = (server: TestServer, overrides: Partial<MemberInput> = {}) =>
  testing.createMember(server, { username: 'editor1', displayName: 'Editor One', role: 'Editor', ...overrides });

export const addCategory = ({ context }: TestServer, category: Partial<CategoryInput> = {}) =>
  asOperationOwner(() => insertCategory(context.db, { shortName: 'space', name: 'Space', description: 'Questions about space.', priority: 10, coverImageId: null, coverAlt: '', ...category }));

/** An approved question with two choices, unless overridden. */
export const addQuestion = ({ context }: TestServer, categoryId: string, question: Partial<NewQuestion> = {}) => asOperationOwner(() => insertQuestion(context.db, {
  categoryId, prompt: 'Which one?', status: 'approved', authorCredit: null, createdBy: null, reviewNote: '',
  choices: [{ text: 'The right one', isCorrect: true }, { text: 'The wrong one', isCorrect: false }], ...question,
}));

type Staff = 'writer' | 'other' | 'moderator' | 'player';
/** Two Editors, a Moderator and a Player, each with a session. */
export async function createStaff(server: TestServer) {
  const roles: Record<Staff, MemberRole> = { writer: 'Editor', other: 'Editor', moderator: 'Moderator', player: 'Player' };
  const people = {} as Record<Staff, { id: string; cookie: string }>;
  for (const [username, role] of Object.entries(roles) as [Staff, MemberRole][]) {
    const { id } = await createMember(server, { username, displayName: `The ${username}`, role });
    people[username] = { id, cookie: await testing.memberCookie(server, username) };
  }
  return people;
}

export async function uploadPng(server: TestServer, { cookie }: { cookie: string }): Promise<{ id: string; url: string }> {
  const { payload, headers } = testing.multipart({}, [{ name: 'file', fileName: 'ship.png', contentType: 'image/png', data: testing.PNG }]);
  const response = await server.app.inject({ method: 'POST', url: '/api/member/uploads', headers: { cookie, ...testing.CSRF, ...headers }, payload });
  assert.equal(response.statusCode, 201, response.body);
  return response.json();
}
