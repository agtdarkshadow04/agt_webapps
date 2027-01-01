import type { Page } from '@playwright/test';
import { ADMIN_STATE, expect, expectGoodPage, test } from './fixtures';
import { CSRF } from './players';
import { seedQuestions } from './seed';

// The dashboard's own tabs: what Ranked mode and the Daily Challenge draw from, the seasons, and the import of the sheet.

test.use({ storageState: ADMIN_STATE });
test.beforeEach(() => { seedQuestions(); });

async function openTab(page: Page, name: string) {
  await page.goto('/admin');
  await page.getByRole('tab', { name, exact: true }).click();
}

test('the Admin chooses the categories of the Daily Challenge and of ranked runs', async ({ page }) => {
  await openTab(page, 'Ranked and daily');
  const categories = page.getByRole('region', { name: 'Categories' });
  const space = () => categories.getByRole('group', { name: 'Space' });
  await space().getByRole('checkbox', { name: /^Daily Challenge · Questions: 12/ }).uncheck();
  await categories.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Saved.')).toBeVisible();
  await page.reload();
  await expect(space().getByRole('checkbox', { name: /^Ranked/ })).toBeChecked();
  await expect(space().getByRole('checkbox', { name: /^Daily/ })).not.toBeChecked();
});

test('the Admin plans a season, changes it and deletes it', async ({ page }) => {
  // Seasons of another test would overlap.
  const { items } = await (await page.request.get('/api/admin/ranked-seasons')).json() as { items: { id: string; version: number; status: string }[] };
  for (const { id, version, status } of items) if (status === 'upcoming') await page.request.delete(`/api/admin/ranked-seasons/${id}?version=${version}`, { headers: CSRF });
  await openTab(page, 'Ranked and daily');
  await page.getByRole('button', { name: 'Add season' }).click();
  const form = page.getByRole('dialog', { name: 'Add season' });
  await expect(form.getByLabel('Name')).toBeFocused();
  await form.getByLabel('Name').fill('Nebula');
  await form.getByLabel('Starts').fill('2090-03-01T00:00');
  await form.getByLabel('Ends').fill('2090-02-01T00:00');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(form.getByText('Ends must be after the start.')).toBeVisible();
  await expectGoodPage(page, 'the form of a season');
  await form.getByLabel('Ends').fill('2090-04-01T00:00');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('The season Nebula was saved.')).toBeVisible();
  const row = page.getByRole('region', { name: 'Ranked seasons' }).getByRole('listitem').filter({ hasText: 'Nebula' });
  await expect(row).toContainText('Upcoming · Mar 1, 2090, 12:00 AM – Apr 1, 2090, 12:00 AM');
  await expectGoodPage(page, 'the Ranked and daily tab');

  await page.getByRole('button', { name: 'Edit: Nebula' }).click();
  const edit = page.getByRole('dialog', { name: 'Edit Nebula' });
  await expect(edit.getByLabel('Starts')).toHaveValue('2090-03-01T00:00');
  await edit.getByLabel('Name').fill('Quasar');
  await edit.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('button', { name: 'Delete: Quasar' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('The season Quasar was deleted.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Edit: Quasar' })).toHaveCount(0);
});

test('the Admin previews and imports the sheet', async ({ page }) => {
  await openTab(page, 'Import');
  await expect(page.getByRole('button', { name: 'Preview' })).toBeDisabled();
  await page.getByLabel('Categories (validCategories.csv)').setInputFiles('tests/fixtures/sheet/validCategories.csv');
  const questions = page.getByLabel('Questions (pendingQuestions.csv)');
  const preview = page.getByRole('button', { name: 'Preview' });
  await questions.setInputFiles({ name: 'photo.csv', mimeType: 'text/csv', buffer: Buffer.from([0xff, 0xd8, 0xff, 0]) });
  await preview.click();
  await expect(page.getByText('photo.csv is not a text file in UTF-8.')).toBeVisible();
  const header = 'category,isApproved,adminNotes,isMultiAnswer,question,answers,correctAnswer,author\n';
  await questions.setInputFiles({ name: 'wrong.csv', mimeType: 'text/csv', buffer: Buffer.from(`${header}Nowhere,TRUE,,FALSE,Which?,"a, b",a,\n`) });
  await preview.click();
  await expect(page.getByText('Questions row 2: category has a value that is not allowed. (Nowhere)')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Import', exact: true })).toHaveCount(0);
  await expectGoodPage(page, 'the problems of an import');
  await questions.setInputFiles('tests/fixtures/sheet/pendingQuestions.csv');
  await preview.click();
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(page.getByText('The import is done: 2 categories and 3 questions were added.')).toBeVisible();
  await preview.click();
  await expect(page.getByText('There is nothing new to import.')).toBeVisible();
  await page.goto('/?category=deep');
  await expect(page.getByRole('heading', { name: 'Deep Space' })).toBeVisible();
});
