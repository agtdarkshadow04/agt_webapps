import type { Browser, Page } from '@playwright/test';
import { ADMIN_STATE } from '@agt/core/testing/browser';
import { expect } from './fixtures';

/** Members of the browser tests, and what a page shows them. */

export const CSRF = { 'x-agt-request': '1' };
const PASSWORD = 'member password 1234';

export async function createPlayer(browser: Browser, username: string, role = 'Player') {
  const context = await browser.newContext({ storageState: ADMIN_STATE });
  const response = await context.request.post('/api/admin/members', { headers: CSRF, data: { username, displayName: username, role, password: PASSWORD } });
  const text = await response.text();
  // A worker that runs again finds the member of the first run.
  if (response.status() !== 201) expect(text).toContain('"code":"duplicate"');
  await context.close();
}
export async function signIn(page: Page, username: string) {
  const response = await page.request.post('/api/member/login', { headers: CSRF, data: { username, password: PASSWORD } });
  expect(response.status(), await response.text()).toBe(200);
}

export const heading = (page: Page, name: string | RegExp) => page.getByRole('heading', { level: 1, name });
export const number = (page: Page, name: string) => page.locator('.numbers > div').filter({ has: page.getByRole('term').getByText(name, { exact: true }) }).getByRole('definition');
