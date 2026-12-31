import { WIDTHS, expect, expectNoAxeViolations, hasHorizontalScroll, test } from './fixtures';
import { seedEvents } from './seed';
import type { Seed } from './seed';

const MONTH = '/?month=2031-09';
let seed: Seed;
test.beforeAll(() => { seed = seedEvents(); });

test('a month shows its published events on each day they touch', async ({ page }) => {
  await page.goto(MONTH);
  await expect(page.getByRole('heading', { level: 1, name: 'AGT Special Events Calendar' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'September 2031' })).toBeVisible();
  await expect(page.getByText('2 matching events intersect this calendar view.')).toBeVisible();
  const table = page.getByRole('table', { name: 'September 2031' });
  await expect(table.getByRole('columnheader')).toHaveCount(7);
  await expect(table.getByRole('link', { name: /Euclid Rally/ })).toHaveText([/Starts/, /Continues/, /Ends/]);
  await expect(table.getByRole('cell', { name: /September 11, 2031/ }).getByRole('link', { name: 'Continues Euclid Rally' })).toBeVisible();
  await expect(page.getByText('Not yet')).toHaveCount(0);
  await expectNoAxeViolations(page, 'a month');
});

test('the months are reached by keyboard, and Back leaves the calendar', async ({ page }) => {
  await page.goto('/?page=login');
  await page.goto(MONTH);
  await page.getByRole('button', { name: 'Next month' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'October 2031' })).toBeVisible();
  await expect(page.getByText('No matching events intersect this calendar view.')).toBeVisible();
  await expect(page).toHaveURL(/month=2031-10$/);
  await expect(page.getByRole('button', { name: 'Next month' })).toBeFocused();
  await page.getByRole('button', { name: 'Previous month' }).click();
  await page.getByLabel('Go to month').fill('2032-01');
  await expect(page.getByRole('heading', { name: 'January 2032' })).toBeVisible();
  await page.getByRole('button', { name: 'Today' }).click();
  await expect(page.getByRole('heading', { name: new Date().toLocaleDateString('en', { month: 'long', year: 'numeric' }) })).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  await page.goBack();
  await expect(page).toHaveURL(/page=login/);
});

test('an event has its own page, and Back finds the month again', async ({ page }) => {
  await page.goto(MONTH);
  await page.getByRole('link', { name: 'Starts Euclid Rally' }).click();
  await expect(page).toHaveURL(new RegExp(`\\?event=${seed.rally}$`));
  await expect(page.getByRole('heading', { level: 1, name: 'Euclid Rally' })).toBeFocused();
  await expect(page.getByText('Galactic Hub')).toBeVisible();
  await expect(page.getByText('Nexus Point')).toBeVisible();
  await expect(page.getByRole('img', { name: /0123456789AB/ }).or(page.getByText('0123456789AB')).first()).toBeVisible();
  await expect(page.getByRole('link', { name: /Open with Glyph Tool/ }))
    .toHaveAttribute('href', 'https://glyph.nms-agt.com/?embed=false&galaxy=Euclid&glyphs=0123456789AB');
  await expect(page.getByRole('region', { name: 'Related links' }).getByRole('link')).toHaveText(['https://example.org/rally']);
  await expect(page.getByText('<script>alert(1)</script>')).toBeVisible();
  await expectNoAxeViolations(page, 'an event');
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'September 2031' })).toBeVisible();
  await expect(page).toHaveURL(/month=2031-09$/);
});

test('an event without a description or a portal address says so, and leads to its month', async ({ page }) => {
  await page.goto(`/?event=${seed.meet}`);
  await expect(page.getByText('This event has no description.')).toBeVisible();
  await expect(page.getByText('To be announced')).toBeVisible();
  await expect(page.getByRole('link', { name: /Open with Glyph Tool/ })).toHaveCount(0);
  await page.getByRole('link', { name: 'Show in the calendar' }).click();
  await expect(page.getByRole('heading', { name: 'September 2031' })).toBeVisible();
});

test('links of the old calendar still open their event', async ({ page }) => {
  for (const old of ['C3D4', 'c3d4', seed.rally]) {
    await page.goto(`/?event_id=${old}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Euclid Rally' })).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/\\?event=${seed.rally}$`));
  }
});

test.describe('an event that is not published', () => {
  // The browser reports the 404 itself.
  test.use({ pageProblems: async ({ page: _page }, use) => use([]) });
  test('is not found, like one that does not exist', async ({ page }) => {
    for (const id of [seed.pending, 'FFFF']) {
      await page.goto(`/?event=${id}`);
      await expect(page.getByRole('heading', { name: 'Event not found' })).toBeFocused();
    }
    await page.getByRole('link', { name: 'Back to the calendar' }).click();
    await expect(page.getByRole('heading', { name: 'AGT Special Events Calendar' })).toBeVisible();
  });
});

test('the search and the filters hold for every month, and are in the address', async ({ page }) => {
  await page.goto(MONTH);
  await page.getByRole('searchbox', { name: 'Search events' }).fill('athena');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/month=2031-09&q=athena$/);
  await page.getByRole('button', { name: 'Filters' }).click();
  const dialog = page.getByRole('dialog', { name: 'Filters' });
  await expectNoAxeViolations(page, 'the filters');
  await expect(dialog.getByLabel('Host').getByRole('option')).toHaveText(['Any', 'Galactic Hub']);
  await dialog.getByLabel('Event type').selectOption('Trade');
  await dialog.getByLabel('Date context').selectOption('Upcoming only');
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(page).toHaveURL(/month=2031-09&q=athena&type=Trade&when=upcoming$/);
  await expect(page.getByText('1 matching event intersects this calendar view.')).toBeVisible();
  await expect(page.getByRole('link', { name: /Euclid Rally/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Next month' }).click();
  await expect(page).toHaveURL(/month=2031-10&q=athena&type=Trade&when=upcoming$/);
  await page.reload();
  await expect(page.getByRole('searchbox', { name: 'Search events' })).toHaveValue('athena');
  await page.getByRole('button', { name: /Trade/ }).click();
  await expect(page).toHaveURL(/month=2031-10&q=athena&when=upcoming$/);
});

test('days and times are those of the chosen time zone', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('agt_event_calendar_settings', JSON.stringify({ locale: 'en', fontScale: '1x', timeZone: 'UTC+02:00' })));
  await page.goto(MONTH);
  await expect(page.getByRole('cell', { name: /September 21, 2031/ }).getByRole('link', { name: '1:30 AM Hyades Trade Meet' })).toBeVisible();
});

test('every width and large text have room for the calendar and an event', async ({ page }) => {
  for (const scale of ['1x', '2x']) {
    await page.addInitScript((fontScale) => localStorage.setItem('agt_event_calendar_settings', JSON.stringify({ locale: 'en', fontScale, timeZone: 'Auto' })), scale);
    for (const address of [MONTH, `/?event=${seed.rally}`]) {
      await page.goto(address);
      await expect(page.getByText('Euclid Rally').first()).toBeVisible();
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 });
        expect(await hasHorizontalScroll(page), `${address} at ${width}px, ${scale}`).toBe(false);
      }
    }
  }
});

test('on a phone, a month is the list of its days with events', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto(MONTH);
  await expect(page.getByRole('link', { name: /Euclid Rally/ })).toHaveCount(3);
  await expect(page.locator('.month-days td:visible')).toHaveCount(4);
  await expect(page.locator('.month-day-name:visible').first()).toHaveText('Wednesday');
  await expectNoAxeViolations(page, 'a month on a phone');
});

test('a member signs in with an AGT account and finds My images', async ({ page }) => {
  await page.goto('/?page=images');
  await expect(page.getByRole('heading', { name: 'Members only' })).toBeVisible();
  await page.getByRole('main').getByRole('link', { name: 'Sign in' }).click();
  await page.getByRole('radio', { name: 'AGT account' }).check();
  await page.getByLabel('Traveller Name').fill('Vega Editor');
  await page.getByLabel('Password', { exact: true }).fill('Vega "Star", +1\\');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('Signed in as Vega Editor.')).toBeVisible();
  await page.goto('/?page=images');
  await expect(page.getByRole('heading', { name: 'My images' })).toBeVisible();
});
