/** The app's test server, with the core's helpers and the game's content. */
import { asOperationOwner } from '@agt/core/server/dataWrite';
import type { MemberInput, TestServer as CoreTestServer, TestServerOptions } from '@agt/core/testing/server';
import * as testing from '@agt/core/testing/server';
import type { CategoryInput } from '../../src/lib/questionRules';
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
  asOperationOwner(() => insertCategory(context.db, { shortName: 'space', name: 'Space', description: 'Questions about space.', priority: 10, ...category }));

/** An approved question with two choices, unless overridden. */
export const addQuestion = ({ context }: TestServer, categoryId: string, question: Partial<NewQuestion> = {}) => asOperationOwner(() => insertQuestion(context.db, {
  categoryId, prompt: 'Which one?', status: 'approved', authorCredit: null, createdBy: null, reviewNote: '',
  choices: [{ text: 'The right one', isCorrect: true }, { text: 'The wrong one', isCorrect: false }], ...question,
}));
