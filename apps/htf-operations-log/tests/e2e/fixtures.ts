/** The core's helpers for browser tests, and the app's own ports. `playwright.config.ts` reads them too. */
export * from '@agt/core/testing/browser';

/** No two apps use the same ports, so their tests can run at once. */
export const E2E_PORT = 18083;
export const E2E_IAM_PORT = 19083;
export const E2E_IAM_API_KEY = 'e2e-iam-api-key-0123';
