import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { WIDTHS, expect, expectNoAxeViolations, hasHorizontalScroll, test } from './fixtures';
import { seedEvents } from './seed';
import type { Seed } from './seed';

const GONE = 'a1b2a1b2-0000-4000-8000-000000000001';
let seed: Seed;
test.beforeAll(() => { seed = seedEvents(); });

const stored = (page: Page) => page.evaluate(() => localStorage.getItem('agt_event_calendar_bookmarks'));
const bookmarks = (page: Page) => page.getByRole('dialog', { name: 'Bookmarks', exact: true });

test('an event is bookmarked by keyboard, found in the list, and taken out again', async ({ page }) => {
  await page.goto(`/?event=${seed.rally}`);
  const toggle = page.getByRole('main').getByRole('button', { name: 'Bookmark', exact: true });
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await toggle.focus();
  await page.keyboard.press('Enter');
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('Bookmark added!')).toBeVisible();
  await page.goto('/');
  await page.getByRole('button', { name: 'Bookmarks', exact: true }).click();
  await expectNoAxeViolations(page, 'the bookmarks');
  await bookmarks(page).getByRole('searchbox').fill('trade');
  await expect(bookmarks(page).getByText('No bookmarked events match your search.')).toBeVisible();
  await bookmarks(page).getByRole('searchbox').fill('athena');
  await bookmarks(page).getByRole('link', { name: 'Euclid Rally' }).click();
  await expect(bookmarks(page)).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1, name: 'Euclid Rally' })).toBeVisible();
  await toggle.click();
  await expect(page.getByText('Bookmark removed!')).toBeVisible();
  expect(await stored(page)).toBe('EVENT_ID');
});

test('the bookmarks of version 3 are still there, and those of events that are gone can go', async ({ page }) => {
  await page.goto('/?page=login');
  await page.evaluate((csv) => localStorage.setItem('agt_event_calendar_bookmarks', csv), `EVENT_ID\r\nC3D4\r\n${GONE}`);
  await page.goto(`/?event=${seed.meet}`);
  await page.getByRole('button', { name: 'Bookmarks', exact: true }).click();
  await expect(bookmarks(page).getByRole('link')).toHaveText(['Euclid Rally']);
  await expect(bookmarks(page).getByText('Bookmarks of events that no longer exist or are not published: 1')).toBeVisible();
  await bookmarks(page).getByRole('button', { name: 'Remove invalid bookmarks' }).click();
  await expect(bookmarks(page).getByText('Invalid bookmarks removed.')).toBeVisible();
  expect(await stored(page)).toBe(`EVENT_ID\r\n${seed.rally}`);
});

test('bookmarks go to a file and come back from it, added to those there are', async ({ page }) => {
  await page.goto('/?page=login');
  await page.evaluate((csv) => localStorage.setItem('agt_event_calendar_bookmarks', csv), `EVENT_ID\r\n${seed.rally}`);
  await page.reload();
  await page.getByRole('button', { name: 'Bookmarks', exact: true }).click();
  const download = page.waitForEvent('download');
  await bookmarks(page).getByRole('button', { name: 'Export' }).click();
  const file = await readFile(await (await download).path());
  expect(file.toString()).toBe(`EVENT_ID\r\n${seed.rally}`);
  await bookmarks(page).getByRole('button', { name: 'Clear all' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Clear all' }).click();
  await expect(bookmarks(page).getByText('No bookmarked events yet.')).toBeVisible();

  const input = bookmarks(page).locator('input[type=file]');
  await input.setInputFiles({ name: 'other.csv', mimeType: 'text/csv', buffer: Buffer.from('NAME\nRally') });
  await expect(bookmarks(page).getByRole('alert')).toContainText('must contain only an EVENT_ID column');
  await input.setInputFiles({ name: 'one.csv', mimeType: 'text/csv', buffer: Buffer.from(`EVENT_ID\n${seed.meet}`) });
  await expect(bookmarks(page).getByRole('link')).toHaveText(['Hyades Trade Meet']);
  await input.setInputFiles({ name: 'two.csv', mimeType: 'text/csv', buffer: file });
  await expect(bookmarks(page).getByRole('link')).toHaveText(['Euclid Rally', 'Hyades Trade Meet']);
});

test.describe('a browser that keeps nothing', () => {
  // The app logs both failures itself.
  test.use({ pageProblems: async ({ page: _page }, use) => use([]) });
  test('says so when a bookmark is not kept', async ({ page }) => {
    await page.addInitScript(() => { Storage.prototype.setItem = () => { throw new Error('full'); }; });
    await page.goto(`/?event=${seed.rally}`);
    const toggle = page.getByRole('main').getByRole('button', { name: 'Bookmark', exact: true });
    await toggle.click();
    await expect(page.getByText('Unable to save bookmarks. Your changes were not applied.')).toBeVisible();
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  });
});

test('the national holidays and the change log open from the header and the footer', async ({ page }) => {
  await page.goto('/');
  const holidays = page.getByRole('button', { name: 'AGT National Holidays' });
  await holidays.click();
  const dialog = page.getByRole('dialog', { name: 'AGT National Holidays' });
  await expect(dialog.getByRole('heading', { level: 3 })).toHaveText(['Launch Day', 'Founding Day']);
  await expect(dialog.getByText('February 28, 2021 · Galactic Hub · Anniversary')).toBeVisible();
  await expectNoAxeViolations(page, 'the holidays');
  await page.keyboard.press('Escape');
  await expect(holidays).toBeFocused();
  await page.getByRole('button', { name: 'AGT Links' }).click();
  await page.getByRole('button', { name: 'Change Log' }).click();
  const changes = page.getByRole('dialog', { name: 'Change Log' });
  await expect(changes.getByRole('heading', { level: 3 })).toHaveText(['March 4, 2026']);
  await expect(changes.getByText('Fixed links')).toBeVisible();
  await expectNoAxeViolations(page, 'the change log');
});

test('the anthem plays only while a reader wants it', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('audio')).toHaveCount(0);
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByLabel('AGT Anthem').selectOption('Unmute');
  const audio = page.locator('audio');
  const playing = () => audio.evaluate((player: HTMLAudioElement) => !player.paused);
  await expect.poll(playing).toBe(true);
  await page.reload();
  await page.getByRole('heading', { level: 1 }).click();
  await expect.poll(playing).toBe(true);
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByLabel('AGT Anthem').selectOption('Mute (Default)');
  await expect(audio).toHaveCount(0);
});

test('every width and large text have room for the lists', async ({ page }) => {
  await page.goto('/?page=login');
  await page.evaluate(([one, two]) => {
    localStorage.setItem('agt_event_calendar_settings', JSON.stringify({ locale: 'en', fontScale: '2x', timeZone: 'Auto' }));
    localStorage.setItem('agt_event_calendar_bookmarks', `EVENT_ID\n${one}\n${two}`);
  }, [seed.rally, GONE]);
  await page.goto('/');
  for (const name of ['Bookmarks', 'AGT National Holidays']) {
    await page.getByRole('button', { name, exact: true }).click();
    const dialog = page.getByRole('dialog', { name, exact: true });
    await expect(dialog.getByRole('listitem').first()).toBeVisible();
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      expect(await hasHorizontalScroll(page), `${name} at ${width}px`).toBe(false);
      expect(await dialog.locator('.dialog-body').evaluate((body) => body.scrollWidth <= body.clientWidth), `${name} at ${width}px`).toBe(true);
    }
    await page.keyboard.press('Escape');
  }
});
