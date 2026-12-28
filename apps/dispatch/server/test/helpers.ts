/** Dispatch's server, members and articles for its tests. */
import type { MemberInput, TestServer as CoreTestServer } from '@agt/core/testing/server';
import * as testing from '@agt/core/testing/server';
import { asOperationOwner } from '@agt/core/server/dataWrite';
import { DISPATCH } from '../app';
import type { AppContext } from '../context';
import { insertArticle, listCategories } from '../repository';
import type { NewArticle } from '../repository';

export { ADMIN, CSRF, MEMBER_PASSWORD, PNG, SETUP_PASSWORD, cookieFrom, makeZip, multipart, setupAdmin } from '@agt/core/testing/server';
export type { MultipartFile } from '@agt/core/testing/server';

export const MEMBER_SESSION_COOKIE = 'agt_dispatch_member_session';

export type TestServer = CoreTestServer<AppContext>;

export const createTestServer = ({ iamApiKey = null, discordWebhooks, ...options }: {
  config?: string; setupPassword?: string | null; staticDir?: string; version?: string;
  iamApiKey?: string | null; discordWebhooks?: Partial<AppContext['discordWebhooks']>;
} = {}): Promise<TestServer> => testing.createTestServer(DISPATCH, {
  ...options, own: { iamApiKey, discordWebhooks: { announce: null, staff: null, ...discordWebhooks } },
});

/** Creates a local member directly: a Reporter at level 0 unless overridden. */
export const createMember = (server: TestServer, overrides: Partial<MemberInput> = {}) =>
  testing.createMember(server, { username: 'reporter1', displayName: 'Reporter One', role: 'Reporter', ...overrides });

/** Signs a local member in and returns their cookie. */
export const memberCookie = (server: TestServer, username = 'reporter1', password?: string, rememberMe?: boolean) =>
  testing.memberCookie(server, username, password, rememberMe);

/** Writes an article straight into the database, published at level 0 in the first category unless overridden. */
export function seedArticle(server: TestServer, overrides: Partial<NewArticle> = {}): string {
  const db = server.context.db;
  const published = overrides.status === undefined || ['scheduled', 'published', 'unpublished'].includes(overrides.status);
  return asOperationOwner(() => insertArticle(db, {
    status: 'published', authorId: null, authorName: 'Reporter One', title: 'An article', body: 'The body of the article.',
    releaseDate: new Date().toISOString().slice(0, 10), categoryId: listCategories(db)[0].id, suggestedLevel: 0,
    securityLevel: published ? 0 : null, publishedAt: published ? new Date().toISOString() : null, ...overrides,
  }));
}
