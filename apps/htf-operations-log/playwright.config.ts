import { browserTests } from '@agt/core/testing/playwright';
import { E2E_DISCORD_PORT, E2E_DISCORD_WEBHOOK_URL, E2E_IAM_API_KEY, E2E_IAM_PORT, E2E_PORT } from './tests/e2e/fixtures';

/** The browser tests run against the built app, on a fresh data directory. */
export default browserTests({
  envPrefix: 'AGT_HTF_OPERATIONS_LOG',
  port: E2E_PORT,
  // AGT sign-in, with a stand-in for AGT IAM: a test never calls the real one.
  config: ['site:', `  publicUrl: http://127.0.0.1:${E2E_PORT}`, 'iam:', '  enabled: true', `  baseUrl: http://127.0.0.1:${E2E_IAM_PORT}`, '  appId: app-e2e', '  roleMap:', '    SUBADMIN1: Archivist'],
  env: { AGT_HTF_OPERATIONS_LOG_IAM_API_KEY: E2E_IAM_API_KEY, AGT_HTF_OPERATIONS_LOG_DISCORD_ANNOUNCE_WEBHOOK_URL: E2E_DISCORD_WEBHOOK_URL },
  services: [{
    command: 'node ../../libraries/agt-sign-in/testing/fake-iam.ts', port: E2E_IAM_PORT,
    env: { FAKE_IAM_PORT: String(E2E_IAM_PORT), FAKE_IAM_API_KEY: E2E_IAM_API_KEY },
  }, {
    // And one for Discord. Announcements are off until a test turns them on.
    command: 'node ../../libraries/discord/testing/fake-discord.ts', port: E2E_DISCORD_PORT, env: { FAKE_DISCORD_PORT: String(E2E_DISCORD_PORT) },
  }],
});
