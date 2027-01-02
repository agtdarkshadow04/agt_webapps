import type { Page } from '@playwright/test';
import { ADMIN_STATE, E2E_ADMIN, expect, expectGoodPage, expectNoAxeViolations, test } from './fixtures';

// The app from its first member on: an Editor signs in, writes a note with an image, changes it and deletes it.

const EDITOR = { username: 'editor1', password: 'member password 1234', displayName: 'Editor One' };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

async function signIn(page: Page, username = EDITOR.username) {
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in' }).click();
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password', { exact: true }).fill(EDITOR.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('Signed in as Editor One.')).toBeVisible();
}

test.describe.serial('notes', () => {
  test('the Admin creates an Editor in the dashboard', async ({ browser }) => {
    const context = await browser.newContext({ storageState: ADMIN_STATE });
    const page = await context.newPage();
    await page.goto('/admin');
    await expect(page.getByRole('tab')).toHaveText(['Images', 'Members', 'Settings', /Server log/, 'Audit log', 'Backup & restore', 'Account']);
    await page.getByRole('tab', { name: 'Members' }).click();
    const form = page.getByRole('region', { name: 'Create a member' });
    await form.getByLabel('Username').fill(EDITOR.username);
    await form.getByLabel('Display name').fill(EDITOR.displayName);
    await form.getByLabel('Role').selectOption('Editor');
    await form.getByLabel('Password').fill(EDITOR.password);
    await form.getByRole('button', { name: 'Create a member' }).click();
    await expect(page.getByText('Member editor1 created.')).toBeVisible();
    await expectNoAxeViolations(page, 'the Members tab');
    await context.close();
  });

  test('a visitor reads, and is asked to sign in before writing', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText('There are no notes yet.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'New note' })).toHaveCount(0);
    await expectGoodPage(page, 'the empty list');
    await page.goto('/?page=write');
    await expect(page.getByRole('heading', { name: 'Editors only' })).toBeVisible();
    await expectGoodPage(page, 'the closed write page');
    await page.goto('/?note=00000000-0000-4000-8000-000000000000');
    await expect(page.getByRole('heading', { name: 'Note not found' })).toBeFocused();
  });

  test('an Editor writes a note with an image, changes it and deletes it', async ({ page }) => {
    await signIn(page);
    await expect(page).toHaveURL('/');
    await page.getByRole('link', { name: 'New note' }).click();

    // What is missing is said at its field.
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Title is required.')).toBeVisible();
    await expectGoodPage(page, 'the write page');

    await page.getByLabel('Title').fill('Star map');
    const text = page.getByRole('textbox', { name: 'Text' });
    await text.fill('## Where\n\nNorth of the core.\n\n');
    await page.getByRole('button', { name: 'Insert image' }).click();
    await page.getByLabel('Image file').setInputFiles({ name: 'map.png', mimeType: 'image/png', buffer: PNG });
    await page.getByLabel('Image description').fill('A star map');
    await page.getByRole('dialog').getByRole('button', { name: 'Insert image' }).click();
    await expect(text).toHaveValue(/!\[A star map\]\(\/uploads\//);
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Note saved.')).toBeVisible();
    await expect(page).toHaveURL(/\?page=write&id=/);

    // Every way out asks while something is not saved.
    const saved = await text.inputValue();
    const unsaved = page.getByRole('alertdialog', { name: 'Leave without saving?' });
    await text.fill('Not saved.');
    const address = page.url();
    for (const leave of [
      () => page.getByRole('link', { name: 'AGT Template' }).first().click(),
      () => page.goBack(),
      () => page.getByRole('button', { name: 'Close' }).click(),
      async () => { await page.getByRole('button', { name: /Editor One/ }).click(); await page.getByRole('button', { name: 'Sign out', exact: true }).click(); },
    ]) {
      await leave();
      await expect(unsaved).toBeVisible();
      await expectNoAxeViolations(page, 'the question before leaving');
      await unsaved.getByRole('button', { name: 'Keep editing' }).click();
      await expect(text).toHaveValue('Not saved.');
      await expect(page).toHaveURL(address);
    }
    let asked = '';
    page.once('dialog', (dialog) => { asked = dialog.type(); void dialog.accept(); });
    await page.reload();
    expect(asked).toBe('beforeunload');
    await expect(text).toHaveValue(saved);

    await page.getByRole('button', { name: 'Close' }).click();
    await expect(page.getByRole('heading', { name: 'Star map' })).toBeFocused();
    await expect(page.getByRole('img', { name: 'A star map' })).toBeVisible();
    await expectGoodPage(page, 'a note');

    await page.getByRole('link', { name: 'Edit the note' }).click();
    await page.getByLabel('Title').fill('Star map, corrected');
    await page.keyboard.press('Enter');
    await expect(page.getByText('Note saved.')).toBeVisible();
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(page.getByRole('heading', { name: 'Star map, corrected' })).toBeVisible();

    // The image is on My images with its use, and in the list the note is a link.
    await page.getByRole('button', { name: /Account/ }).click();
    await page.getByRole('link', { name: 'My images' }).click();
    await expect(page.getByRole('link', { name: 'Star map, corrected' })).toBeVisible();
    await page.goto('/');
    await expectGoodPage(page, 'the list');
    await page.getByRole('link', { name: 'Star map, corrected' }).click();

    await page.getByRole('button', { name: 'Delete the note' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete the note' }).click();
    await expect(page.getByText('Note deleted.')).toBeVisible();
    await expect(page.getByText('There are no notes yet.')).toBeVisible();
  });

  test('a traveller signs in with their AGT account', async ({ page }) => {
    await page.goto('/?page=login');
    await page.getByRole('radio', { name: 'AGT account' }).check();
    await page.getByLabel('Traveller Name').fill('Vega Editor');
    await page.getByLabel('Password', { exact: true }).fill('Vega "Star", +1\\');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByText('Signed in as Vega Editor.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'New note' })).toBeVisible();
  });
});

test('the Admin changes the username of a member, and their own', async ({ browser, page }) => {
  await signIn(page);
  const context = await browser.newContext({ storageState: ADMIN_STATE });
  const admin = await context.newPage();
  await admin.goto('/admin');
  await admin.getByRole('tab', { name: 'Members' }).click();
  const row = admin.getByRole('listitem').filter({ hasText: EDITOR.displayName });
  await row.getByText(`Edit ${EDITOR.displayName}`).click();
  const username = row.getByLabel('Username');
  await expect(username).toHaveValue(EDITOR.username);
  await username.fill('no spaces');
  await row.getByRole('button', { name: 'Save' }).click();
  await expect(row.getByText('Username has an invalid format.')).toBeVisible();
  await username.fill('Editor.One');
  await row.getByRole('button', { name: 'Save' }).click();
  await expect(row).toContainText('editor.one · Editor');
  await expect(username).toHaveValue('editor.one');
  await expectGoodPage(admin, 'the form of a member');
  // An AGT account has no username here.
  const traveller = admin.getByRole('listitem').filter({ hasText: 'Vega Editor' });
  await traveller.getByText('Edit Vega Editor').click();
  await expect(traveller.getByLabel('Username')).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible();
  await signIn(page, 'editor.one');

  await admin.getByRole('tab', { name: 'Account' }).click();
  const form = admin.getByRole('region', { name: 'Change username' });
  const rename = async (name: string, password: string) => {
    await form.getByLabel('Username').fill(name);
    await form.getByLabel('Current password').fill(password);
    await form.getByRole('button', { name: 'Change username' }).click();
  };
  await rename('captain', 'not the password');
  await expect(form.getByRole('alert')).toBeVisible();
  await rename('captain', E2E_ADMIN.password);
  await expect(admin.getByText('Username changed. Other sessions were signed out.')).toBeVisible();
  await expect(form.getByRole('alert')).toHaveCount(0);
  await expect(admin.getByText('captain')).toBeVisible();
  await expectGoodPage(admin, 'the Account tab');
  await rename(E2E_ADMIN.username, E2E_ADMIN.password);
  await expect(admin.getByText('captain')).toHaveCount(0);
  // Each change ended the saved session, so the new one takes its place.
  await context.storageState({ path: ADMIN_STATE });
  await context.close();
});

test('the Admin signs in to the dashboard', async ({ page }) => {
  await page.goto('/admin');
  await page.getByLabel('Username').fill(E2E_ADMIN.username);
  await page.getByLabel('Password').fill(E2E_ADMIN.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('tab', { name: 'Images', selected: true })).toBeVisible();
});
