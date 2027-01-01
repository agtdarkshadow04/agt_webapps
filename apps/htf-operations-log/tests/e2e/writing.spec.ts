import type { Browser, Page } from '@playwright/test';
import { ADMIN_STATE, expect, expectGoodPage, expectNoAxeViolations, test } from './fixtures';

const CSRF = { 'x-agt-request': '1' };
const PASSWORD = 'writing e2e password 1';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const TITLE = 'First Survey of Outer Zehkovs';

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
const body = (page: Page) => page.getByRole('textbox', { name: 'Text', exact: true });
async function choose(page: Page, item: string) {
  await page.getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('menuitem', { name: item, exact: true }).click();
}

test.beforeAll(async ({ browser }) => {
  await createMember(browser, 'writing.traveller', 'Tess', 'Traveller');
  await createMember(browser, 'writing.archivist', 'Arlo', 'Archivist');
  await createMember(browser, 'writing.manager', 'Mina', 'Manager');
});

test.describe.serial('writing and review', () => {
  let address = '';

  test('a visitor is asked to sign in, and goes on from there', async ({ page }) => {
    await page.goto('/?page=my-logs');
    await expect(heading(page, 'Members only')).toBeVisible();
    await page.locator('.state-panel').getByRole('link', { name: 'Sign in' }).click();
    await page.getByLabel('Username').fill('writing.traveller');
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/\?author=me$/);
    await expect(page.getByText('No log matches these filters.')).toBeVisible();
    await expect(page.getByRole('button', { name: /^Moderation/ })).toHaveCount(0);
  });

  test('a Traveller writes a log that saves itself, with an image, and sends it for review', async ({ page }) => {
    await signInAs(page, 'writing.traveller');
    await page.goto('/');
    await page.getByRole('banner').getByRole('link', { name: 'Write a log' }).click();
    await expect(heading(page, 'Write a log')).toBeFocused();
    await expectGoodPage(page, 'the empty form');
    await body(page).fill('We mapped forty-one systems.');
    await expect(page.getByText('28 of 1500 characters')).toBeVisible();
    await expect(page.getByText('Draft saved.')).toBeVisible();
    await expect(page).toHaveURL(/\?page=write&id=[0-9a-f-]{36}$/);
    // A draft saves itself on the way out.
    await body(page).fill('We mapped forty systems.');
    await page.getByRole('banner').getByRole('link', { name: 'Timeline' }).click();
    await expect(page).toHaveURL(/\?page=timeline$/);
    await page.goBack();
    await expect(body(page)).toHaveValue('We mapped forty systems.');

    await page.getByRole('button', { name: 'Submit for review' }).click();
    await expect(page.getByText('Title is required.')).toBeVisible();
    await page.getByLabel('Title').fill('Survey');
    // Only Details still lacks something, so it opens.
    await page.getByRole('button', { name: 'Submit for review' }).click();
    const details = page.getByRole('dialog', { name: 'Log details' });
    await expect(details.getByText('Significance is required.')).toBeVisible();
    await details.getByLabel('Significance').selectOption('Major');
    await details.getByLabel('Event type').selectOption({ index: 1 });
    await details.getByLabel('Region').fill('Zehkovs');
    await details.getByLabel('Galactic coordinates').fill('0804:0079:0801:0211');
    await expect(details.locator('.portal-code-value')).toHaveText('0211FA002005');
    await expect(details.getByLabel('Reporting traveller')).toHaveValue('Tess');
    await expect(details.getByLabel('Reporting traveller')).toHaveAttribute('readonly');
    await details.getByLabel('Links').fill('https://example.org/survey\nsurvey');
    await expectNoAxeViolations(page, 'the Details dialog');
    await details.getByRole('button', { name: 'Done' }).click();
    await page.getByRole('button', { name: 'Submit for review' }).click();
    await expect(details.getByText('Links (2) must be an http:// or https:// address.')).toBeVisible();
    await details.getByLabel('Links').fill('https://example.org/survey');
    await details.getByRole('button', { name: 'Done' }).click();

    await page.getByRole('button', { name: 'Upload an image' }).click();
    const upload = page.getByRole('dialog', { name: 'Upload an image' });
    await upload.getByLabel('Image file').setInputFiles({ name: 'map.png', mimeType: 'image/png', buffer: PNG });
    await upload.getByLabel('Image description').fill('The map');
    await upload.getByRole('button', { name: 'Upload an image' }).click();
    const image = page.getByRole('group', { name: 'Image 1' });
    await expect(image.getByLabel('Caption')).toHaveValue('The map');
    await expect(image.getByLabel('URL')).toHaveCount(0);
    await image.getByLabel('Credit').fill('Tess');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Title should have 4–6 words; it has 1.')).toBeVisible();
    await page.getByLabel('Title').fill(TITLE);
    await expectGoodPage(page, 'the form');

    await page.getByRole('button', { name: 'Submit for review' }).click();
    await expect(heading(page, TITLE)).toBeVisible();
    await expect(page.getByText('Waiting for review', { exact: true })).toBeVisible();
    await expect(page.locator('.review-history')).toContainText('Submitted for review · Tess');
    await expect(page.locator('.log-image')).toHaveJSProperty('naturalWidth', 1);
    await expect(page.getByRole('heading', { name: 'Share' })).toHaveCount(0);
    address = page.url();
    await expectGoodPage(page, 'a submitted log');
  });

  test('an Archivist finds it in the archive’s Moderation and sends it back with a note', async ({ page }) => {
    await page.goto(address);
    await expect(heading(page, 'Log not found')).toBeVisible();
    await signInAs(page, 'writing.archivist');
    await page.goto('/');
    const moderation = page.getByRole('button', { name: /^Moderation/ });
    await moderation.click();
    await expect(page).toHaveURL(/\?status=submitted$/);
    await expect(moderation).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.card').filter({ hasText: TITLE })).toContainText('Waiting for review');
    await expectGoodPage(page, 'the review queue');
    await page.getByRole('link', { name: TITLE }).click();
    await choose(page, 'Request changes');
    const dialog = page.getByRole('alertdialog', { name: 'Request changes' });
    await dialog.getByRole('button', { name: 'Request changes' }).click();
    await expect(dialog.getByText('Note to the author is required.')).toBeVisible();
    await expectNoAxeViolations(page, 'the Request changes dialog');
    await dialog.getByLabel('Note to the author').fill('Which systems?');
    await dialog.getByRole('button', { name: 'Request changes' }).click();
    await expect(page.getByText('Sent back to the author.')).toBeVisible();
    await expect(page.getByText('Note from Arlo:')).toBeVisible();
  });

  test('its author follows the header to it, changes it and sends it again; the Archivist publishes it', async ({ page }) => {
    await signInAs(page, 'writing.traveller');
    await page.goto('/');
    await page.getByRole('banner').getByRole('link', { name: 'Changes requested (1)' }).click();
    await page.getByRole('link', { name: TITLE }).click();
    await page.getByRole('link', { name: 'Edit', exact: true }).click();
    await expect(page.getByText('Which systems?')).toBeVisible();
    await body(page).fill('We mapped forty-one systems, Oseidon first.');
    await page.getByRole('button', { name: 'Submit again' }).click();
    await expect(page.locator('.notification-bar, [role="status"]').getByText('Submitted for review.').first()).toBeVisible();
    await expect(page.getByRole('banner').getByRole('link', { name: /Changes requested/ })).toHaveCount(0);

    await signInAs(page, 'writing.archivist');
    await page.goto(address);
    await page.getByRole('button', { name: 'Publish', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Publish', exact: true })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Share' })).toBeVisible();
    await page.request.post('/api/member/logout', { headers: CSRF });
    await page.goto(address);
    await expect(heading(page, TITLE)).toBeVisible();
    await expect(page.locator('.review-history')).toHaveCount(0);
  });

  test('a change of the published log is proposed, compared and accepted', async ({ page }) => {
    await signInAs(page, 'writing.traveller');
    await page.goto(address);
    await page.getByRole('link', { name: 'Propose a change' }).click();
    await expect(page.getByRole('button', { name: 'Save', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Submit the revision' }).click();
    await expect(page.getByText('The revision changes nothing in the published log.')).toBeVisible();
    await body(page).fill('We mapped forty-two systems, Oseidon first.');
    await page.getByRole('button', { name: 'Submit the revision' }).click();
    await expect(page.getByText('Revision waiting for review')).toBeVisible();
    const proposal = page.getByRole('region', { name: /^Revision by Tess/ });
    await expect(proposal.locator('ins, .diff-added').first()).toContainText('forty-two');
    await expect(page.locator('.reader-text')).toContainText('forty-one');
    await expectGoodPage(page, 'a log with a proposed change');

    await signInAs(page, 'writing.archivist');
    await page.goto(address);
    await page.getByRole('button', { name: 'Accept the revision' }).click();
    await expect(page.getByText('Revision accepted: the published log is updated.')).toBeVisible();
    await expect(proposal).toHaveCount(0);
    await expect(page.locator('.reader-text')).toContainText('forty-two');
  });

  test('a Manager finds every log, edits a published one at once, and deletes it', async ({ page }) => {
    await signInAs(page, 'writing.manager');
    await page.goto('/');
    await page.getByRole('button', { name: /^Filters/ }).click();
    const filters = page.getByRole('dialog', { name: 'Filters' });
    await expect(filters.getByLabel('Status')).toHaveValue('published');
    await filters.getByLabel('Status').selectOption('any');
    await expectNoAxeViolations(page, 'the filters of a member');
    await filters.getByRole('button', { name: 'Done' }).click();
    await expect(page).toHaveURL(/\?status=any$/);
    await page.getByRole('link', { name: TITLE }).click();
    await page.getByRole('link', { name: 'Edit', exact: true }).click();
    await expect(page.getByText('Your changes go live')).toBeVisible();
    await body(page).fill('We mapped forty-three systems.');
    // What is not saved yet stays with the Manager.
    await page.goBack();
    await expect(page.locator('.reader-text')).toContainText('forty-two');
    await page.getByRole('link', { name: 'Edit', exact: true }).click();
    await expect(body(page)).toHaveValue('We mapped forty-three systems.');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Changes saved.')).toBeVisible();
    await page.getByRole('button', { name: 'Close the editor' }).click();
    await expect(page.locator('.reader-text')).toContainText('forty-three');
    await expect(page.locator('.review-history')).toContainText('Edited by a reviewer · Mina');
    await choose(page, 'Delete');
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByText('Log deleted.')).toBeVisible();
    await page.goto(address);
    await expect(heading(page, 'Log not found')).toBeVisible();
  });
});
