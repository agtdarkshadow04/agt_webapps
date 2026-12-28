import type { Locator, Page } from '@playwright/test';
import { ADMIN_STATE, expect, test } from './fixtures';

// Every dialog opens from the keyboard, keeps Tab inside, closes on Escape and returns focus to its opener (A11Y-2).

async function checkDialog(page: Page, opener: Locator, role: 'dialog' | 'alertdialog' = 'dialog') {
  await opener.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole(role);
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute('aria-modal', 'true');
  const label = await dialog.getAttribute('aria-labelledby');
  expect(label, 'aria-labelledby').toBeTruthy();
  await expect(page.locator(`[id="${label}"]`)).not.toBeEmpty();
  // Initial focus is inside the dialog, and Tab and Shift+Tab never leave it.
  await expect.poll(() => dialog.evaluate((element) => element.contains(document.activeElement))).toBe(true);
  for (const key of [...Array(25).fill('Tab'), ...Array(25).fill('Shift+Tab')] as string[]) {
    await page.keyboard.press(key);
    expect(await dialog.evaluate((element) => element.contains(document.activeElement)), `focus after ${key}`).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
}

test('public dialogs', async ({ page }) => {
  await page.goto('/');
  await checkDialog(page, page.getByRole('button', { name: 'Settings', exact: true }));
  await page.getByRole('button', { name: 'AGT Links' }).click();
  await checkDialog(page, page.getByRole('button', { name: 'Embed headlines' }));
});

test('dialogs close with their close button and with a click beside them', async ({ page }) => {
  await page.goto('/');
  const opener = page.getByRole('button', { name: 'Statistics' });
  const dialog = page.getByRole('dialog', { name: 'Statistics' });
  await opener.click();
  await dialog.getByRole('button', { name: 'Close dialog' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
  await opener.click();
  await dialog.getByRole('heading', { name: 'Statistics' }).click();
  await expect(dialog).toBeVisible();
  await page.mouse.click(3, 3);
  await expect(dialog).toHaveCount(0);
});

test.describe('admin dashboard', () => {
  test.use({ storageState: ADMIN_STATE });

  test('asks in the page before a backup download and before clearing the server log', async ({ page }) => {
    await page.goto('/admin');
    await page.getByRole('tab', { name: 'Backup & restore' }).click();
    const download = page.getByRole('button', { name: 'Download backup' });
    await checkDialog(page, download, 'alertdialog');
    await download.click();
    const file = page.waitForEvent('download');
    await page.getByRole('alertdialog').getByRole('button', { name: 'Download backup' }).click();
    expect((await file).suggestedFilename()).toMatch(/\.zip$/);

    await page.getByRole('tab', { name: /^Server log/ }).click();
    await checkDialog(page, page.getByRole('button', { name: 'Clear log' }), 'alertdialog');
    // The dashboard's own heading and text sizes do not reach into the dialog.
    await page.getByRole('button', { name: 'Clear log' }).click();
    await expect(page.getByRole('alertdialog').getByRole('heading')).toHaveCSS('font-size', '20px');
    await expect(page.getByRole('alertdialog').getByText('Delete every server log entry?')).toHaveCSS('font-size', '16px');
  });
});
