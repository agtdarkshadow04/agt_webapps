import assert from 'node:assert/strict';
import { after, describe, it } from 'node:test';
import { logStartup } from '@agt/core/server/startup';
import { DISPATCH } from '../app';
import { parseConfigText, resolveConfig } from '../config';
import { CSRF, createTestServer } from './helpers';
import type { TestServer } from './helpers';

// AGT sign-in is the library's, with its own tests (libraries/agt-sign-in/test). Here: that Dispatch uses it as it should.

const servers: TestServer[] = [];
after(async () => { for (const server of servers) await server.close(); });
async function server(config: string, iamApiKey: string | null = null) {
  const created = await createTestServer({ config, iamApiKey });
  servers.push(created);
  return created;
}
const publicIam = async (test: TestServer) => (await test.app.inject({ method: 'GET', url: '/api/settings/public' })).json().iam;

describe('AGT sign-in in Dispatch', () => {
  it('maps the tiers to Dispatch\'s roles, Reader without a mapping', () => {
    const iam = (text: string) => resolveConfig(parseConfigText(text), text, 'config.yaml', '/tmp', {}).iam;
    assert.deepEqual(iam(''), { baseUrl: null, appId: null, timeoutSeconds: 10, defaultRole: 'Reader', roleMap: {} });
    assert.deepEqual(iam('iam:\n  roleMap:\n    ADMIN: Chief Editor\n').roleMap, { ADMIN: 'Chief Editor' });
    assert.throws(() => iam('iam:\n  roleMap:\n    ADMIN: Admin\n'), /iam\.roleMap/);
  });

  it('tells the public pages whether it is available, and where', async () => {
    const configured = 'iam:\n  baseUrl: https://iam.example.org\n  appId: app07\n';
    assert.deepEqual(await publicIam(await server(configured, 'key')), { signIn: false });
    assert.deepEqual(await publicIam(await server(`${configured}  enabled: true\n`, 'key')), { signIn: true, url: 'https://iam.example.org' });
  });

  it('is off without configuration, and says at every start what it still needs', async () => {
    const off = await server('');
    const signIn = await off.app.inject({ method: 'POST', url: '/api/member/iam/login', headers: CSRF, payload: { travellerName: 'Atlas', password: 'x' } });
    assert.deepEqual([signIn.statusCode, signIn.json().error], [403, 'iam_disabled']);
    const warnings: string[] = [];
    const log = { info: () => {}, warn: (_data: object, message: string) => warnings.push(message) };
    logStartup(log as never, DISPATCH, (await server('iam:\n  enabled: true\n  appId: app07\n')).context, { migrations: [], logMigrations: [], address: '' });
    assert.ok(warnings.includes('AGT sign-in is on but not available: set iam.baseUrl, AGT_DISPATCH_IAM_API_KEY.'), warnings.join('\n'));
  });
});
