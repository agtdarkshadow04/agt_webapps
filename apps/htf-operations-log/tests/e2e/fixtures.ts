/** The core's helpers for browser tests, and the app's own ports. `playwright.config.ts` reads them too. */
import type { Page } from '@playwright/test';
import { WIDTHS, expect, expectNoAxeViolations, hasHorizontalScroll } from '@agt/core/testing/browser';

export * from '@agt/core/testing/browser';

/** No two apps use the same ports, so their tests can run at once. */
export const E2E_PORT = 18083;
export const E2E_IAM_PORT = 19083;
export const E2E_IAM_API_KEY = 'e2e-iam-api-key-0123';
export const E2E_DISCORD_PORT = 20083;
export const E2E_DISCORD_WEBHOOK_URL = `http://127.0.0.1:${E2E_DISCORD_PORT}/api/webhooks/1000/e2e-announce-token`;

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
