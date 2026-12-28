import type { Page } from '@playwright/test';
import { WIDTHS, expect, expectNoAxeViolations, hasHorizontalScroll, test } from './fixtures';
import { daysAgo, deleteArticles, seedArticles } from './seed';

// The notification bar: a page's messages below the header (agt_webapps#3). Confirmations go by themselves, unless the
// pointer or the focus is on them; errors stay until they are closed or the page changes.

const TITLE = 'E2E messages Zephyrite';
let id = '';
test.beforeAll(() => { [id] = seedArticles([{ title: TITLE, releaseDate: daysAgo(3) }]); });
test.afterAll(() => deleteArticles([id]));

const confirmation = (page: Page) => page.getByRole('banner').getByRole('status').filter({ hasText: 'Link copied.' });
const closeOf = (page: Page) => page.getByRole('button', { name: 'Dismiss message' });
const copy = (page: Page) => page.getByRole('button', { name: 'Copy link' });

/** The article, with a stopped clock and a clipboard that takes or refuses the link. */
async function open(page: Page, takes: boolean) {
  await page.addInitScript((works) => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => (works ? Promise.resolve() : Promise.reject(new Error('refused'))) } });
  }, takes);
  await page.clock.install();
  await page.goto(`/?article=${id}`);
  await expect(page.getByRole('heading', { level: 1, name: TITLE })).toBeVisible();
}

test('a confirmation goes by itself, but not while the pointer or the focus is on it', async ({ page }) => {
  await open(page, true);
  // The region is there before the first message, so that a screen reader announces it.
  await expect(page.getByRole('banner').getByRole('status')).toHaveCount(1);
  await copy(page).click();
  await expect(confirmation(page)).toBeVisible();
  await expectNoAxeViolations(page, 'a confirmation');
  await page.clock.runFor(6500);
  await expect(confirmation(page)).toHaveCount(0);

  await copy(page).click();
  await page.locator('.notification').hover();
  await page.clock.runFor(20_000);
  await expect(confirmation(page)).toBeVisible();
  await page.mouse.move(600, 600);
  await page.clock.runFor(6500);
  await expect(confirmation(page)).toHaveCount(0);

  await copy(page).click();
  await closeOf(page).focus();
  await page.mouse.move(600, 600);
  await page.clock.runFor(20_000);
  await expect(confirmation(page)).toBeVisible();
  // Closed from the keyboard, the focus goes back to where it was.
  await page.keyboard.press('Enter');
  await expect(confirmation(page)).toHaveCount(0);
  await expect(copy(page)).toBeFocused();
});

test('an error stays until it is closed or another page opens, in view while the page scrolls', async ({ page }) => {
  await open(page, false);
  const error = page.getByRole('banner').getByRole('alert');
  await copy(page).click();
  await expect(error).toContainText('Unable to copy the link');
  await page.clock.runFor(60_000);
  await expect(error).toBeVisible();
  await expectNoAxeViolations(page, 'an error');

  await page.evaluate(() => { document.querySelector('main')!.style.minHeight = '4000px'; window.scrollTo(0, 2000); });
  await expect(error).toBeInViewport();
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    expect(await hasHorizontalScroll(page), `an error at ${width}px`).toBe(false);
  }
  await page.evaluate(() => document.documentElement.setAttribute('data-font-scale', '2x'));
  await page.setViewportSize({ width: 300, height: 900 });
  expect(await hasHorizontalScroll(page), 'an error at 300 px and 2×').toBe(false);
  await page.evaluate(() => document.documentElement.removeAttribute('data-font-scale'));
  await page.setViewportSize({ width: 1280, height: 900 });

  await closeOf(page).click();
  await expect(error).toHaveCount(0);

  // A repeated error replaces the first instead of stacking, and goes with its page.
  await copy(page).click();
  await copy(page).click();
  await expect(error).toHaveCount(1);
  await page.getByRole('banner').getByRole('link', { name: /home page$/ }).click();
  await expect(page.locator('.list-table')).toBeVisible();
  await expect(error).toHaveCount(0);
});
