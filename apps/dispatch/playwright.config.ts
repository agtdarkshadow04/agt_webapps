import { browserTests } from '@agt/core/testing/playwright';
import {
  E2E_DIRECTORY_PORT, E2E_DISCORD_PORT, E2E_EMBED_HOST_ORIGIN, E2E_DISCORD_STAFF_WEBHOOK_URL, E2E_IAM_API_KEY, E2E_IAM_PORT, E2E_PORT,
} from './tests/e2e/fixtures';

/** Browser tests (AGT web app spec TEST-6). Run with `npm run test:e2e`. */
export default browserTests({
  envPrefix: 'AGT_DISPATCH',
  port: E2E_PORT,
  config: [
    // The app's own address: Discord messages (discord.spec.ts) need it, and the Atom feed exists with it.
    'site:',
    `  publicUrl: http://127.0.0.1:${E2E_PORT}`,
    // AGT sign-in against the fake AGT IAM (IAM-11); iam.enabled stays a dashboard setting so the tests can switch it.
    'iam:',
    `  baseUrl: http://127.0.0.1:${E2E_IAM_PORT}`,
    '  appId: app-e2e',
    '  roleMap:',
    '    SUBADMIN1: Editor',
    // The embed may be framed by the page embed.spec.ts serves on this loopback origin (EMB-3).
    'embed:',
    `  allowedOrigins: ['${E2E_EMBED_HOST_ORIGIN}']`,
    // The civilization list syncs from the fake directory (civilizations.spec.ts, FET-7), never the real one.
    'civilizations:',
    `  sourceUrl: http://127.0.0.1:${E2E_DIRECTORY_PORT}/civilizations.csv`,
  ],
  env: { AGT_DISPATCH_IAM_API_KEY: E2E_IAM_API_KEY, AGT_DISPATCH_DISCORD_STAFF_WEBHOOK_URL: E2E_DISCORD_STAFF_WEBHOOK_URL },
  services: [
    // The fake AGT IAM the app's AGT sign-in calls (iam.spec.ts, IAM-11).
    {
      command: 'node ../../libraries/agt-sign-in/testing/fake-iam.ts', port: E2E_IAM_PORT,
      env: { FAKE_IAM_PORT: String(E2E_IAM_PORT), FAKE_IAM_API_KEY: E2E_IAM_API_KEY },
    },
    // The fake Discord webhook the staff messages and test messages go to (discord.spec.ts, DSC-7).
    {
      command: 'node ../../libraries/discord/testing/fake-discord.ts', port: E2E_DISCORD_PORT,
      env: { FAKE_DISCORD_PORT: String(E2E_DISCORD_PORT) },
    },
    // The fake civilization directory the Civilizations tab syncs from (civilizations.spec.ts, FET-7).
    { command: 'node tests/e2e/fake-directory.ts', port: E2E_DIRECTORY_PORT, env: { FAKE_DIRECTORY_PORT: String(E2E_DIRECTORY_PORT) } },
  ],
});
