import { ADMIN_STATE, expect, test } from './fixtures';

// Status messages appear in a live region (A11Y-4).

test.use({ storageState: ADMIN_STATE });

test('saving a setting is announced in the header, until another tab opens', async ({ page }) => {
  await page.goto('/admin');
  await page.getByRole('tab', { name: 'Settings' }).click();
  await expect(page.getByRole('tab', { name: 'Settings' })).toHaveAttribute('aria-selected', 'true');
  const title = page.getByRole('textbox', { name: 'site.title' });
  await title.fill('AGT Dispatch (test)');
  await page.getByRole('button', { name: 'Save settings' }).click();
  const saved = page.getByRole('banner').getByRole('status').filter({ hasText: 'Saved' });
  await expect(saved).toBeVisible();
  await page.getByRole('button', { name: 'Reset to default' }).first().click();
  await expect(title).toHaveValue('AGT Dispatch');
  await expect(saved).toBeVisible();
  await page.getByRole('tab', { name: 'Account' }).click();
  await expect(saved).toHaveCount(0);
});
