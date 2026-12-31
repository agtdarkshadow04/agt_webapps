/** What every app's browser tests share (TEST-6): the watch over the page's problems, axe, widths, and first-run setup. */
import AxeBuilder from '@axe-core/playwright';
import { expect, test as base } from '@playwright/test';
import type { Page } from '@playwright/test';

export const E2E_SETUP_PASSWORD = 'e2e-setup-password-0123';
export const E2E_ADMIN = { username: 'e2e-admin', password: 'correct horse battery staple' };
/** Signed-in browser state saved by the setup project. */
export const ADMIN_STATE = 'tests/e2e/.auth/admin.json';
export const WIDTHS = [300, 520, 640, 760, 1180];

/**
 * Collects console errors, uncaught page errors and CSP violations for every test, and fails the test if there are
 * any (TEST-6: no console errors and no CSP violations).
 */
export const test = base.extend<{ pageProblems: string[] }>({
  pageProblems: [async ({ page }, use) => {
    const problems: string[] = [];
    page.on('console', (message) => {
      // The browser logs every 4xx response as "Failed to load resource"; a test that expects one (a wrong password,
      // the signed-out session check) checks it itself. Script errors and 5xx responses always count.
      if (message.type() !== 'error' || /^Failed to load resource: the server responded with a status of 4\d\d/.test(message.text())) return;
      problems.push(`console: ${message.text()}`);
    });
    page.on('pageerror', (error) => problems.push(`page error: ${error.message}`));
    await page.addInitScript(() => {
      document.addEventListener('securitypolicyviolation', (event) => {
        console.error(`CSP violation: ${event.violatedDirective} ${event.blockedURI}`);
      });
    });
    await use(problems);
    expect(problems, 'console errors or CSP violations').toEqual([]);
  }, { auto: true }],
});

export { expect };

/** True if the page scrolls horizontally (UI-12), once it has taken up a changed window: a shown tooltip moves in a frame. */
export function hasHorizontalScroll(page: Page): Promise<boolean> {
  return page.evaluate(async () => {
    for (let frame = 0; frame < 2; frame += 1) await new Promise((resolve) => { requestAnimationFrame(resolve); });
    return document.documentElement.scrollWidth > window.innerWidth;
  });
}

/** No WCAG 2.2 AA problem that axe can find on the page as it is now. */
export async function expectNoAxeViolations(page: Page, label: string) {
  // Measure the settled page: a dialog fading in is semi-transparent, which axe would report as low contrast.
  await page.waitForFunction(() => document.getAnimations()
    .every((animation) => animation.playState !== 'running' || animation.effect?.getTiming().iterations === Infinity));
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  const summary = results.violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`);
  expect(summary, `axe violations on ${label}`).toEqual([]);
}

/** The page as it is fits every width, at twice the text size too, and axe finds nothing on it. */
export async function expectGoodPage(page: Page, label: string) {
  await expectNoAxeViolations(page, label);
  const size = page.viewportSize()!;
  for (const fontSize of ['', '200%']) {
    await page.evaluate((value) => { document.documentElement.style.fontSize = value; }, fontSize);
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: size.height });
      expect(await hasHorizontalScroll(page), `${label} at ${width} px, text ${fontSize || '100%'}`).toBe(false);
    }
  }
  await page.evaluate(() => { document.documentElement.style.fontSize = ''; });
  await page.setViewportSize(size);
}

/** First-run setup through the UI (AUTH-5), once, as the setup project the other tests depend on; saves the signed-in Admin. */
export function firstRunSetup(): void {
  test('first-run setup creates the admin account and signs in', async ({ page }) => {
    await page.goto('/admin');
    await expect(page.getByRole('heading', { name: 'Create the admin account' })).toBeVisible();
    await page.getByLabel('Setup password').fill(E2E_SETUP_PASSWORD);
    await page.getByLabel('Username').fill(E2E_ADMIN.username);
    await page.getByLabel('New password').fill(E2E_ADMIN.password);
    await page.getByLabel('Confirm password').fill(E2E_ADMIN.password);
    await page.getByRole('button', { name: 'Create admin account' }).click();
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();

    await page.context().storageState({ path: ADMIN_STATE });
  });
}
