import { ADMIN_STATE, WIDTHS, expect, hasHorizontalScroll, test } from './fixtures';
import { daysAgo, deleteArticles, seedArticles } from './seed';

// No horizontal page scroll at the reference widths, and at 300 px with the 2× font scale (UI-12, A11Y-6).

const SETTINGS_KEY = 'agt_dispatch_settings';

for (const width of WIDTHS) {
  test(`no horizontal scroll at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(await hasHorizontalScroll(page), 'page').toBe(false);
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    expect(await hasHorizontalScroll(page), 'settings dialog').toBe(false);
  });
}

test('no horizontal scroll at 300 px with the 2× font scale', async ({ page }) => {
  await page.setViewportSize({ width: 300, height: 900 });
  await page.addInitScript((key) => {
    window.localStorage.setItem(key, JSON.stringify({ fontScale: '2x', locale: 'en', timeZone: 'Auto' }));
  }, SETTINGS_KEY);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).not.toBe('16px');
  expect(await hasHorizontalScroll(page), 'page at 2×').toBe(false);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  expect(await hasHorizontalScroll(page), 'settings dialog at 2×').toBe(false);
});

test.describe('admin dashboard', () => {
  test.use({ storageState: ADMIN_STATE });

  for (const width of WIDTHS) {
    test(`no horizontal scroll at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/admin');
      await expect(page.getByRole('tab').first()).toBeVisible();
      await page.waitForLoadState('networkidle');
      expect(await hasHorizontalScroll(page)).toBe(false);
    });
  }

  // German has the longest words.
  for (const locale of ['en', 'de']) {
    test(`no horizontal scroll in any tab at 300 px with the 2× font scale (${locale})`, async ({ page }) => {
      const ids = seedArticles([{ title: 'An article in the Articles tab with a long title', releaseDate: daysAgo(2) }]);
      await page.setViewportSize({ width: 300, height: 900 });
      await page.addInitScript(([key, language]) => {
        window.localStorage.setItem(key, JSON.stringify({ fontScale: '2x', locale: language, timeZone: 'Auto' }));
      }, [SETTINGS_KEY, locale]);
      try {
        await page.goto('/admin');
        await expect(page.getByRole('tab').first()).toBeVisible();
        for (const tab of await page.getByRole('tab').all()) {
          await tab.click();
          await page.waitForLoadState('networkidle');
          await expect(page.locator('.loading-note')).toHaveCount(0);
          expect(await hasHorizontalScroll(page), (await tab.textContent()) ?? '').toBe(false);
        }
      } finally {
        deleteArticles(ids);
      }
    });
  }
});
