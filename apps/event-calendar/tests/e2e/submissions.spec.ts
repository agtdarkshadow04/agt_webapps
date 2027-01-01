import type { Browser, Locator, Page } from '@playwright/test';
import { ADMIN_STATE, expect, expectGoodPage, test } from './fixtures';
import { seedEvents } from './seed';

const CSRF = { 'x-agt-request': '1' };
const PASSWORD = 'submission e2e password 1';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

async function createMember(browser: Browser, username: string, displayName: string, role: string) {
  const context = await browser.newContext({ storageState: ADMIN_STATE });
  const response = await context.request.post('/api/admin/members', { headers: CSRF, data: { username, displayName, role, password: PASSWORD } });
  const text = await response.text();
  // A worker that runs again finds the member of the first run.
  if (response.status() !== 201) expect(text).toContain('"code":"duplicate"');
  await context.close();
}

async function signInAs(page: Page, username: string) {
  await page.request.post('/api/member/logout', { headers: CSRF });
  const response = await page.request.post('/api/member/login', { headers: CSRF, data: { username, password: PASSWORD } });
  expect(response.status(), await response.text()).toBe(200);
}

const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });
const banner = (page: Page) => page.getByRole('banner');
const details = (page: Page) => page.getByRole('dialog', { name: 'Event details' });

async function choose(page: Page, item: string) {
  await page.getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('menuitem', { name: item, exact: true }).click();
}

async function fillDetails(dialog: Locator) {
  await dialog.getByLabel('Start date and time').fill('2031-09-10T12:00');
  await dialog.getByLabel('Region').fill('Core');
  await dialog.getByLabel('System').fill('New Athena');
  await dialog.getByLabel('Portal code').fill('0123456789ab');
}

test.beforeAll(async ({ browser }) => {
  seedEvents();
  await createMember(browser, 'submit.editor', 'Edda', 'Editor');
  await createMember(browser, 'submit.moderator', 'Mona', 'Moderator');
});

test.describe.serial('submitting and review', () => {
  test('a visitor submits an event with a cover, solving the captcha', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('agt_event_calendar_settings', JSON.stringify({ locale: 'en', fontScale: '1x', timeZone: 'UTC+02:00' })));
    await page.goto('/');
    await banner(page).getByRole('link', { name: 'Add an event' }).click();
    await expect(heading(page, 'Add an event')).toBeFocused();
    await expect(page.getByRole('button', { name: 'Insert image' })).toHaveCount(0);
    await expectGoodPage(page, 'the empty form');

    await page.getByRole('button', { name: 'Submit for review' }).click();
    await expect(page.getByText('Event name is required.')).toBeVisible();
    await page.getByLabel('Event name').fill('Visitor Rally');
    await page.getByLabel('Event type').fill('Race');
    await page.getByRole('textbox', { name: 'Text', exact: true }).fill('Bring a **fast** ship.');
    await page.goBack();
    await page.getByRole('alertdialog', { name: 'Leave without saving?' }).getByRole('button', { name: 'Keep editing' }).click();
    // Only Details still lacks something, so it opens.
    await page.getByRole('button', { name: 'Submit for review' }).click();
    await expect(details(page).getByText('Region is required.')).toBeVisible();
    await fillDetails(details(page));
    await expect(details(page).getByText('UTC: Sep 10, 2031, 10:00 AM')).toBeVisible();
    await details(page).getByLabel('Cover image').setInputFiles({ name: 'cover.png', mimeType: 'image/png', buffer: PNG });
    await expect(details(page).getByText('cover.png')).toBeVisible();
    await expectGoodPage(page, 'the details');
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'Submit for review' }).click();
    const last = page.getByRole('dialog', { name: 'Submit the event' });
    await expect(last.getByRole('checkbox')).toBeVisible();
    await expectGoodPage(page, 'the captcha');
    await last.getByRole('button', { name: 'Submit for review' }).click();
    await expect(last.getByRole('alert')).toBeVisible();
    await last.getByLabel('AGT username').fill('Ana');
    // The captcha solves itself once the dialog is used.
    await expect(last.getByText('Verified')).toBeVisible();
    await expect(last.getByRole('alert')).toHaveCount(0);
    await last.getByRole('button', { name: 'Submit for review' }).click();
    await expect(page.getByText('Thank you! Your event was submitted and is awaiting review.')).toBeVisible();
    await expect(page).toHaveURL(/\/$/);
  });

  test('an Editor submits one without a captcha, changes it and withdraws it, by keyboard', async ({ page }) => {
    await page.goto('/?page=submissions');
    await page.locator('.state-panel').getByRole('link', { name: 'Sign in' }).click();
    await page.getByLabel('Username').fill('submit.editor');
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.keyboard.press('Enter');
    await expect(heading(page, 'My submissions')).toBeVisible();
    await expect(page.getByText('You have not submitted any events yet.')).toBeVisible();

    await banner(page).getByRole('link', { name: 'Add an event' }).focus();
    await page.keyboard.press('Enter');
    await page.getByLabel('Event name').fill('Editor Meet');
    await page.getByLabel('Event type').fill('Trade');
    await page.getByRole('button', { name: 'Details' }).focus();
    await page.keyboard.press('Enter');
    await fillDetails(details(page));
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'Details' })).toBeFocused();
    await page.getByRole('button', { name: 'Submit for review' }).focus();
    await page.keyboard.press('Enter');
    await expect(heading(page, 'My submissions')).toBeVisible();
    await expect(page.getByText('Thank you! Your event was submitted and is awaiting review.')).toBeVisible();
    await expect(page.getByRole('button', { name: /^Moderation/ })).toHaveCount(0);
    await expectGoodPage(page, 'My submissions');

    await page.getByRole('link', { name: 'Editor Meet' }).click();
    await expect(heading(page, 'Editor Meet')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Bookmark', exact: true })).toHaveCount(0);
    await expectGoodPage(page, 'an event that waits');
    await page.getByRole('main').getByRole('link', { name: 'Edit' }).click();
    await page.getByLabel('Event name').fill('Editor Fair');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Changes saved.')).toBeVisible();
    await page.goto('/?page=submissions');
    await page.getByRole('link', { name: 'Editor Fair' }).click();
    await choose(page, 'Withdraw');
    await page.getByRole('alertdialog').getByRole('button', { name: 'Withdraw' }).click();
    await expect(page.getByText('The event was withdrawn.')).toBeVisible();
  });

  test('a Moderator publishes, rejects and unpublishes', async ({ page }) => {
    await signInAs(page, 'submit.moderator');
    await page.goto('/');
    await page.getByRole('link', { name: /Moderation/ }).click();
    await expect(heading(page, 'Moderation')).toBeVisible();
    await expect(page.getByRole('main').getByRole('listitem').or(page.getByRole('main').getByRole('row'))).not.toHaveCount(0);
    await expectGoodPage(page, 'Moderation');
    await page.getByRole('link', { name: 'Visitor Rally' }).click();
    await expect(page.getByText('Ana')).toHaveCount(0);
    await page.getByRole('button', { name: 'Publish' }).click();
    await expect(page.getByText('The event was published.')).toBeVisible();
    await choose(page, 'Unpublish');
    await page.getByRole('alertdialog').getByRole('button', { name: 'Unpublish' }).click();
    await expect(page.getByText('The event was unpublished.')).toBeVisible();
    await page.goto('/?page=moderation');
    await page.getByRole('link', { name: 'Not yet' }).click();
    await choose(page, 'Reject');
    await page.getByRole('alertdialog').getByRole('button', { name: 'Reject' }).click();
    await expect(page.getByText('The event was rejected.')).toBeVisible();
    await page.goto('/?page=moderation');
    await expect(page.getByText('No events are waiting for review.')).toBeVisible();
  });
});
