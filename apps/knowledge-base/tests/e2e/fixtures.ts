import { expect } from '@agt/core/testing/browser';
import type { Page } from '@playwright/test';

/** The core's helpers for browser tests, and the app's own ports. `playwright.config.ts` reads them too. */
export * from '@agt/core/testing/browser';

/** No two apps use the same ports, so their tests can run at once. */
export const E2E_PORT = 18081;
export const E2E_IAM_PORT = 19081;
export const E2E_IAM_API_KEY = 'e2e-iam-api-key-0123';

export const MEMBER_PASSWORD = 'member password 1234';

export async function signIn(page: Page, { username, displayName }: { username: string; displayName: string }) {
  await page.goto('/?page=login');
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password', { exact: true }).fill(MEMBER_PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText(`Signed in as ${displayName}.`)).toBeVisible();
}
