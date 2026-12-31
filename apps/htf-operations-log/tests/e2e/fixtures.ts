/** The core's helpers for browser tests, and the app's own ports. `playwright.config.ts` reads them too. */
export * from '@agt/core/testing/browser';

/** No two apps use the same ports, so their tests can run at once. */
export const E2E_PORT = 18083;
export const E2E_IAM_PORT = 19083;
export const E2E_IAM_API_KEY = 'e2e-iam-api-key-0123';
export const E2E_DISCORD_PORT = 20083;
export const E2E_DISCORD_WEBHOOK_URL = `http://127.0.0.1:${E2E_DISCORD_PORT}/api/webhooks/1000/e2e-announce-token`;
