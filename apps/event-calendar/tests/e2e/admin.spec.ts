import type { Page } from '@playwright/test';
import { ADMIN_STATE, expect, expectGoodPage, test } from './fixtures';
import { seedEvents } from './seed';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

test.use({ storageState: ADMIN_STATE });
test.beforeEach(() => { seedEvents(); });

async function openTab(page: Page, name: string) {
  await page.goto('/admin');
  await page.getByRole('tab', { name, exact: true }).click();
  await expect(page.getByRole('heading', { level: 2, name })).toBeVisible();
}

async function choose(page: Page, item: string) {
  await page.getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('menuitem', { name: item, exact: true }).click();
}

test('the Admin finds events by status and name, and decides on one that waits', async ({ page }) => {
  await openTab(page, 'Events');
  const rows = page.locator('.member-row');
  await expect(rows).toHaveCount(3);
  await expectGoodPage(page, 'the Events tab');
  await page.getByLabel('Status').selectOption({ label: 'Pending (1)' });
  await expect(rows).toHaveCount(1);
  await page.getByRole('button', { name: 'View: Not yet' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Not yet' })).toBeFocused();
  await expectGoodPage(page, 'an event in the dashboard');
  await choose(page, 'Reject');
  await page.getByRole('alertdialog').getByRole('button', { name: 'Reject' }).click();
  await expect(page.locator('.chips').getByText('Rejected')).toBeVisible();
  await page.getByRole('button', { name: 'All events' }).click();
  await expect(page.getByText('No events match.')).toBeVisible();

  await page.getByLabel('Status').selectOption('');
  await page.getByRole('searchbox').fill('trade');
  await page.keyboard.press('Enter');
  await expect(rows).toHaveCount(1);
  await page.getByRole('button', { name: 'View: Hyades Trade Meet' }).click();
  await page.getByRole('button', { name: 'All events' }).click();
  await expect(page.getByRole('button', { name: 'View: Hyades Trade Meet' })).toBeFocused();
});

test('the Admin creates an event with a cover, publishes, edits and deletes it', async ({ page }) => {
  await openTab(page, 'Events');
  await page.getByRole('button', { name: 'New event' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Add an event' })).toBeFocused();
  await expect(page.getByRole('button', { name: 'Insert image' })).toHaveCount(0);
  await expectGoodPage(page, 'the form in the dashboard');
  await page.getByLabel('Event name').fill('Admin Rally');
  await page.getByLabel('Event type').fill('Race');
  await page.getByRole('textbox', { name: 'Text', exact: true }).fill('Bring a **fast** ship.');
  await page.getByRole('button', { name: 'Create the event' }).click();
  const details = page.getByRole('dialog', { name: 'Event details' });
  await details.getByLabel('Start date and time').fill('2031-09-10T12:00');
  await details.getByLabel('Region').fill('Core');
  await details.getByLabel('System').fill('New Athena');
  await details.getByLabel('Portal code').fill('0123456789ab');
  await details.getByLabel('Cover image').setInputFiles({ name: 'cover.png', mimeType: 'image/png', buffer: PNG });
  await expect(details.getByText('cover.png')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Create the event' }).click();
  await expect(page.getByText('The event was created. Publish it to put it on the calendar.')).toBeVisible();
  await expect(page.locator('.event-cover img')).toHaveJSProperty('naturalWidth', 1);
  await expectGoodPage(page, 'the created event');

  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.locator('.chips').getByText('Published')).toBeVisible();
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByLabel('Event name').fill('Night Rally');
  await page.getByRole('button', { name: 'Save' }).first().click();
  await expect(page.getByText('Changes saved.')).toBeVisible();
  await page.getByRole('button', { name: 'Close the editor' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Night Rally' })).toBeFocused();

  await choose(page, 'Delete');
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('The event was deleted.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'View: Night Rally' })).toHaveCount(0);
});

test('the Admin keeps the national holidays', async ({ page }) => {
  await openTab(page, 'National holidays');
  const rows = page.locator('.member-row');
  await expect(rows).toHaveCount(2);
  await expectGoodPage(page, 'the holidays');
  await page.getByRole('button', { name: 'New holiday' }).click();
  const dialog = page.getByRole('dialog', { name: 'New holiday' });
  await expect(dialog.getByLabel('Name')).toBeFocused();
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog.getByText('Name is required.')).toBeVisible();
  await expectGoodPage(page, 'the holiday form');
  await dialog.getByLabel('Name').fill('First Contact');
  await dialog.getByLabel('Host').fill('AGT');
  await dialog.getByLabel('Date').fill('2020-01-02');
  await dialog.getByLabel('Type').fill('Festival');
  await dialog.getByLabel('Type').press('Enter');
  await expect(page.getByText('Saved.')).toBeVisible();
  await expect(rows.first()).toContainText('First Contact');
  await page.getByRole('button', { name: 'Unpublish: First Contact' }).click();
  await expect(rows.first()).toContainText('Unpublished');
  await page.getByRole('button', { name: 'Delete: First Contact' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
  await expect(rows).toHaveCount(2);
});

test('the Admin keeps the change log', async ({ page }) => {
  await openTab(page, 'Change log');
  await expect(page.locator('.member-row')).toHaveCount(1);
  await expectGoodPage(page, 'the change log');
  await page.getByRole('button', { name: /^Edit: / }).click();
  const dialog = page.getByRole('dialog');
  await expectGoodPage(page, 'the change log form');
  await dialog.getByLabel('Changes').fill('New filters\nFixed links\nA new header');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('.member-row li')).toHaveText(['New filters', 'Fixed links', 'A new header']);
});
