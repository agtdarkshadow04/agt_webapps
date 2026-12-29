import type { Page } from '@playwright/test';
import { ADMIN_STATE, WIDTHS, expect, expectNoAxeViolations, hasHorizontalScroll, test } from './fixtures';
import { seedLogs } from './seed';
import type { Seed } from './seed';

/** The page as it is fits every width, at twice the text size too, and axe finds nothing on it. */
async function expectGoodPage(page: Page, label: string) {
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

test.describe.serial('the archive', () => {
  let seed: Seed;

  test('is empty at first', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText('No logs have been published yet.')).toBeVisible();
    await expectGoodPage(page, 'the empty archive');
    seed = seedLogs();
  });

  test('lists the published logs, the newest first, a page at a time', async ({ page }) => {
    await page.goto('/');
    const header = page.getByRole('banner');
    await expect(header).toContainText('Hyades Travellers Foundation');
    await expect(header.locator('img')).toHaveJSProperty('naturalWidth', 256);
    await expect(header.getByRole('link', { name: 'AGT History App' })).toHaveAttribute('href', 'https://history.nms-agt.com/');
    const cards = page.locator('.card');
    await expect(cards).toHaveCount(24);
    await expect(page.getByText('Logs: 26')).toBeVisible();
    const first = cards.first();
    await expect(first.getByRole('heading')).toHaveText('HTF/ITF Embassy Exchange');
    await expect(first).toContainText('Major');
    await expect(first).toContainText('Jun 13, 2026 · Stardate 3742.13.06 · Reported by AGTDarkShadow04');
    await expect(first).toContainText('Isdoraijung › Umuiri Cloud › Isdoraijung Travellers Foundation Star › ITF Capital');
    await expectGoodPage(page, 'the archive');
    await page.getByRole('button', { name: 'Show more' }).click();
    await expect(cards).toHaveCount(26);
    await expect(cards.last().getByRole('heading')).toHaveText('Survey 1');
    await expect(page.getByText('Not yet reviewed')).toHaveCount(0);
  });

  test('opens a log at its own address, with everything it records', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('link', { name: 'HTF/ITF Embassy Exchange' }).click();
    await expect(page).toHaveURL(new RegExp(`\\?log=${seed.full}$`));
    const title = page.getByRole('heading', { level: 1, name: 'HTF/ITF Embassy Exchange' });
    await expect(title).toBeFocused();
    await expect(page.getByText('3742.13.06 – 3742.14.06')).toBeVisible();
    await expect(page.getByText('They stand as testaments to *friendship*.'), 'a log is plain text').toBeVisible();
    await expect(page.getByText('AGTDarkShadow04, Fulgre')).toBeVisible();

    const image = page.getByRole('img', { name: 'The embassy' });
    await expect(image).toHaveAttribute('referrerpolicy', 'no-referrer');
    await expect(page.getByText('[Its garden]'), 'a missing image is its caption').toBeVisible();
    await expect(page.getByText('Image: Fulgre')).toBeVisible();

    const glyphs = page.locator('.portal-glyphs');
    await expect(glyphs).toHaveText('00FBF3545C3E');
    await expect(glyphs).toHaveCSS('font-family', '"NMS Glyphs Mono"');
    await expect(page.locator('.portal-code-value')).toHaveText('00FBF3545C3E');
    await expect(page.getByText('No planet was given, so the first glyph is 0.')).toBeVisible();

    const links = page.getByRole('region', { name: 'Links', exact: true }).getByRole('link');
    await expect(links, 'only web addresses').toHaveCount(1);
    await expect(links).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(page.getByRole('link', { name: 'Open in the AGT History App' })).toHaveAttribute('href', 'https://history.nms-agt.com/');
    await expectGoodPage(page, 'a log');

    await page.goBack();
    await expect(page.getByRole('heading', { level: 1, name: 'Operations logs' })).toBeVisible();
  });

  test('never says whether a log that is not published exists', async ({ page }) => {
    for (const id of [seed.hidden, '3f2b8c1e-9d4a-4f6b-8a2c-1e5d7f9b0a3c']) {
      await page.goto(`/?log=${id}`);
      await expect(page.getByRole('heading', { name: 'Log not found' })).toBeFocused();
      await expect(page.getByText('This log does not exist or is not published.')).toBeVisible();
    }
    await expectGoodPage(page, 'a missing log');
  });

  test('is translated, and its footer leads to the CSV, the HTF and who maintains it', async ({ page }) => {
    await page.addInitScript(() => window.localStorage.setItem('agt_htf_operations_log_settings', JSON.stringify({ locale: 'de', timeZone: 'Auto', fontScale: '1x' })));
    await page.goto('/');
    await expect(page.locator('.card').first()).toContainText('Bedeutend');
    await expect(page.locator('.card').first()).toContainText('Sternzeit 3742.13.06');
    const footer = page.locator('.site-footer');
    await footer.getByRole('button').first().click();
    await expect(footer.getByRole('link', { name: /CSV/ })).toHaveAttribute('href', '/api/published-logs.csv');
    await expect(footer.locator('a[href="https://www.nms-htf.com/"]')).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(footer.getByRole('link', { name: /HTF Internal Records Division/ })).toHaveAttribute('href', 'https://www.nms-htf.com/about/divisions/internal-records');
    await expectGoodPage(page, 'the open footer');
  });
});

test('the Admin creates an Archivist, who finds their images from the account', async ({ browser, page }) => {
  const context = await browser.newContext({ storageState: ADMIN_STATE });
  const admin = await context.newPage();
  await admin.goto('/admin');
  await admin.getByRole('tab', { name: 'Members' }).click();
  const form = admin.getByRole('region', { name: 'Create a member' });
  await form.getByLabel('Username').fill('archivist');
  await form.getByLabel('Display name').fill('Ada');
  await expect(form.getByLabel('Role').getByRole('option')).toHaveText(['Traveller', 'Archivist', 'Manager']);
  await form.getByLabel('Role').selectOption('Archivist');
  await form.getByLabel('Password').fill('member password 1234');
  await form.getByRole('button', { name: 'Create a member' }).click();
  await expect(admin.getByText('Member archivist created.')).toBeVisible();
  await expectNoAxeViolations(admin, 'the Members tab');
  await context.close();

  await page.goto('/?page=images');
  await expect(page.getByRole('heading', { name: 'Members only' })).toBeVisible();
  await expectGoodPage(page, 'the images without a member');
  await page.locator('.state-panel').getByRole('link', { name: 'Sign in' }).click();
  await page.getByLabel('Username').fill('archivist');
  await page.getByLabel('Password', { exact: true }).fill('member password 1234');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('Signed in as Ada.')).toBeVisible();
  await page.getByRole('button', { name: /Ada/ }).click();
  await expect(page.getByRole('dialog')).toContainText('Archivist');
  await page.getByRole('dialog').getByRole('link', { name: 'My images' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'My images' })).toBeVisible();
});
