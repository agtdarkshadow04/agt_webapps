/** Shared by the browser tests (TEST-6): the core's helpers, and Dispatch's own values. `playwright.config.ts` reads them too. */
export * from '@agt/core/testing/browser';

export const E2E_PORT = 18084;
/** The fake AGT IAM (libraries/agt-sign-in/testing/fake-iam.ts) and the API key the app sends it (IAM-11). */
export const E2E_IAM_PORT = 4182;
export const E2E_IAM_API_KEY = 'e2e-iam-api-key-0123';
/** The fake Discord webhook (libraries/discord/testing/fake-discord.ts) that the staff webhook posts to (DSC-7); announce stays unset. */
export const E2E_DISCORD_PORT = 4183;
export const E2E_DISCORD_STAFF_WEBHOOK_URL = `http://127.0.0.1:${E2E_DISCORD_PORT}/api/webhooks/1000/e2e-staff-token`;

export const E2E_DIRECTORY_PORT = 4184;
/** The origin the test config.yaml lets frame the embed (EMB-3); embed.spec.ts serves its host page there itself. */
export const E2E_EMBED_HOST_PORT = 4185;
export const E2E_EMBED_HOST_ORIGIN = `http://127.0.0.1:${E2E_EMBED_HOST_PORT}`;
