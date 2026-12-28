/** The app's test server, with the core's helpers. */
import type { MemberInput, TestServer as CoreTestServer, TestServerOptions } from '@agt/core/testing/server';
import * as testing from '@agt/core/testing/server';
import { APP } from '../app';
import type { AppContext } from '../context';

export { CSRF, PNG, memberCookie, multipart, setupAdmin } from '@agt/core/testing/server';

export type TestServer = CoreTestServer<AppContext>;

export const createTestServer = (options: TestServerOptions<AppContext> = {}): Promise<TestServer> =>
  testing.createTestServer(APP, { ...options, own: { iamApiKey: null, ...options.own } });

/** Creates a local member: an Editor, unless overridden. */
export const createMember = (server: TestServer, overrides: Partial<MemberInput> = {}) =>
  testing.createMember(server, { username: 'editor1', displayName: 'Editor One', role: 'Editor', ...overrides });
