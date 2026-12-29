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

test.describe('finding logs', () => {
  const cards = (page: Page) => page.locator('.card');

  test('searches words, and keeps them in the address', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('searchbox', { name: 'Search the logs' }).fill('embas');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\?q=embas$/);
    await expect(cards(page)).toHaveCount(1);
    await expect(page.getByText('Logs: 1', { exact: true })).toBeVisible();
    await page.getByRole('searchbox').fill('nothing like this');
    await page.keyboard.press('Enter');
    await expect(page.getByText('No published log matches this search.')).toBeVisible();
    await page.goBack();
    await expect(page.getByRole('searchbox')).toHaveValue('embas');
    await expect(cards(page)).toHaveCount(1);
  });

  test('filters, says what is wrong with a filter, and shows what is active', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Filters', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Filters' });
    await expect(dialog.getByLabel('Traveller', { exact: true })).toHaveAccessibleDescription('Reported the log or is mentioned in it.');
    await expect(dialog.locator('datalist option[value="Umuiri Cloud"]')).toHaveCount(1);
    await dialog.getByLabel('Event type').selectOption('Lore');
    await dialog.getByLabel('Galaxy').fill('Andromeda');
    await dialog.getByLabel('Starting from').fill('2024-01-10');
    await dialog.getByLabel('Starting until').fill('2024-01-09');
    await dialog.getByRole('button', { name: 'Done' }).click();
    await expect(dialog.getByText('Galaxy has a value that is not allowed.')).toBeVisible();
    await expect(dialog.getByText('Starting until is outside the allowed range.')).toBeVisible();
    await expectGoodPage(page, 'the filters');
    await dialog.getByLabel('Galaxy').fill('hyades');
    await dialog.getByLabel('Starting until').fill('2024-01-12');
    await dialog.getByRole('button', { name: 'Done' }).click();
    await expect(page).toHaveURL(/\?eventType=Lore&galaxy=Hyades&from=2024-01-10&to=2024-01-12$/);
    await expect(cards(page)).toHaveCount(3);
    const active = page.getByRole('list', { name: 'Active filters' });
    await expect(active.getByRole('listitem')).toHaveText(['Event type: Lore', 'Galaxy: Hyades', 'Starting from: Jan 10, 2024', 'Starting until: Jan 12, 2024']);
    await expectGoodPage(page, 'the filtered archive');
    await active.getByRole('button', { name: /Starting until/ }).click();
    await expect(cards(page)).toHaveCount(16);
  });

  test('a name leads to its page, from a card and from a log', async ({ page }) => {
    await page.goto('/');
    await cards(page).first().getByRole('link', { name: 'AGTDarkShadow04' }).click();
    await expect(page).toHaveURL(/\?traveller=AGTDarkShadow04$/);
    await expect(page.getByRole('heading', { level: 1, name: 'AGTDarkShadow04' })).toBeFocused();
    await expect(page.locator('.title-bar-facts')).toContainText('Reported26');
    await cards(page).first().getByRole('link', { name: 'HTF/ITF Embassy Exchange' }).click();
    await page.getByRole('link', { name: 'Isdoraijung Travellers Foundation', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Isdoraijung Travellers Foundation' })).toBeFocused();
    await expect(page.locator('.title-bar')).toContainText('Civilization');
    await expect(page.locator('.title-bar-facts')).toContainText('Jun 13, 2026');
    await expect(cards(page)).toHaveCount(1);
    await expectGoodPage(page, 'a civilization');
    await page.goto('/?traveller=nobody');
    await expect(page.getByText('No published log names nobody.')).toBeVisible();
  });

  test('the timeline has every log by year', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('banner').getByRole('link', { name: 'Timeline' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Timeline' })).toBeFocused();
    await expect(page.locator('.timeline-logs > li')).toHaveCount(26);
    await page.getByRole('navigation', { name: 'Years' }).getByRole('link', { name: '2024' }).click();
    await expect(page.getByRole('heading', { name: '2024 · Stardate 3740' })).toBeInViewport();
    await expectGoodPage(page, 'the timeline');
    await page.getByRole('link', { name: 'Survey 25' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Survey 25' })).toBeFocused();
  });

  test('the statistics count the logs and open them', async ({ page }) => {
    await page.goto('/?page=timeline');
    await page.getByRole('button', { name: 'Statistics' }).click();
    const dialog = page.getByRole('dialog', { name: 'Statistics' });
    await expect(dialog.getByText('Published logs: 26')).toBeVisible();
    await expectGoodPage(page, 'the statistics');
    await dialog.getByRole('table', { name: 'Logs per year' }).getByRole('link', { name: '2024' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page).toHaveURL(/\?from=2024-01-01&to=2024-12-31$/);
    await expect(page.getByText('Logs: 25', { exact: true })).toBeVisible();
    await page.goto('/?page=stats');
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page).toHaveURL(/\/$/);
    await expect(cards(page)).toHaveCount(24);
  });

  test('the footer leads to the Atom feed', async ({ page, request }) => {
    await page.goto('/');
    const footer = page.locator('.site-footer');
    await footer.getByRole('button').first().click();
    await expect(footer.getByRole('link', { name: 'Atom feed' })).toHaveAttribute('href', '/api/published-logs.atom');
    expect((await (await request.get('/api/published-logs.atom')).text()).split('<entry>')).toHaveLength(27);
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
