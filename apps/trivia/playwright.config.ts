import { browserTests } from '@agt/core/testing/playwright';
import { E2E_IAM_API_KEY, E2E_IAM_PORT, E2E_PORT } from './tests/e2e/fixtures';

/** The browser tests run against the built app, on a fresh data directory. */
export default browserTests({
  envPrefix: 'AGT_TRIVIA',
  port: E2E_PORT,
  // AGT sign-in, with a stand-in for AGT IAM: a test never calls the real one.
  config: ['iam:', '  enabled: true', `  baseUrl: http://127.0.0.1:${E2E_IAM_PORT}`, '  appId: app-e2e', '  roleMap:', '    SUBADMIN1: Editor', 'ranked:', '  enabled: true', '  questionsPerRun: 3', '  cooldownDays: 0'],
  env: { AGT_TRIVIA_IAM_API_KEY: E2E_IAM_API_KEY },
  services: [{
    command: 'node ../../libraries/agt-sign-in/testing/fake-iam.ts', port: E2E_IAM_PORT,
    env: { FAKE_IAM_PORT: String(E2E_IAM_PORT), FAKE_IAM_API_KEY: E2E_IAM_API_KEY },
  }],
});
