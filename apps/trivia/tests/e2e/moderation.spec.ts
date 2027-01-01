import type { Page } from '@playwright/test';
import { expect, expectGoodPage, expectNoAxeViolations, test } from './fixtures';
import { createPlayer, heading, signIn } from './players';
import { seedQuestions } from './seed';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const TYPED = 'Who guides the Travellers?';

test.beforeAll(async ({ browser }) => {
  seedQuestions();
  await createPlayer(browser, 'reportplayer');
  await createPlayer(browser, 'reportjudge', 'Moderator');
});

/** Plays the quiz with every type until its short answer, and gets that one wrong. */
async function answerWrongly(page: Page, text: string) {
  await page.goto('/?category=types');
  await page.getByRole('button', { name: /quiz|questions/i }).filter({ hasText: /7|every/i }).first().click();
  const title = page.getByRole('heading', { level: 1 });
  for (;;) {
    await expect(title).toBeFocused();
    const prompt = await title.textContent();
    if (prompt === TYPED) break;
    if (await page.getByRole('radio').count()) await page.getByRole('radio').first().check();
    else if (await page.getByRole('checkbox').count()) await page.getByRole('checkbox').first().check();
    else if (await page.getByRole('combobox').count()) for (let index = 0; index < 3; index += 1) await page.getByRole('combobox').nth(index).selectOption({ index: index + 1 });
    else if (await page.getByRole('textbox').count()) await page.getByRole('textbox').first().fill('1');
    await page.getByRole('button', { name: 'Lock answer' }).click();
    await page.getByRole('button', { name: /^(Next question|View results)$/ }).click();
  }
  await page.getByRole('textbox').fill(text);
  await page.getByRole('button', { name: 'Lock answer' }).click();
}

test('a member reports a question, and a Moderator finds and closes the report', async ({ page, browser }) => {
  await answerWrongly(page, 'The great eye');
  await expect(page.getByText('Not quite')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Report a problem' }), 'for members only').toHaveCount(0);

  await signIn(page, 'reportplayer');
  await answerWrongly(page, 'The great eye');
  await page.getByRole('button', { name: 'Report a problem' }).click();
  const dialog = page.getByRole('dialog', { name: 'Report a problem' });
  await dialog.getByRole('button', { name: 'Send report' }).click();
  await expect(dialog.getByText('Reason is required.')).toBeVisible();
  await dialog.getByRole('combobox', { name: 'Reason' }).selectOption({ label: 'My answer should have counted' });
  await expect(dialog.getByText('The great eye')).toBeVisible();
  await dialog.getByRole('textbox', { name: 'Details' }).fill('That is another name for it.');
  await expectGoodPage(page, 'the report');
  await dialog.getByRole('button', { name: 'Send report' }).click();
  await expect(page.getByText('Thanks! A Moderator will look at your report.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Report a problem' })).toBeDisabled();

  const context = await browser.newContext();
  const review = await context.newPage();
  await signIn(review, 'reportjudge');
  await review.goto('/');
  await review.getByRole('link', { name: /^Questions.*1/ }).click();
  await review.getByRole('button', { name: /^Reported questions/ }).click();
  await expect(review).toHaveURL(/reports=open/);
  await expect(review.getByRole('main').getByRole('listitem').getByRole('heading')).toHaveText([TYPED]);
  await expectNoAxeViolations(review, 'the reported questions');
  await review.getByRole('link', { name: TYPED }).click();
  const reports = review.getByRole('region', { name: 'Reports' });
  await expect(reports).toContainText('My answer should have counted');
  await expect(reports).toContainText('That is another name for it.');
  await expectGoodPage(review, 'a question with a report');
  await reports.getByRole('button', { name: 'Mark resolved' }).click();
  const confirm = review.getByRole('alertdialog');
  await confirm.getByRole('textbox', { name: 'Note for the record' }).fill('Accepted now.');
  await confirm.getByRole('button', { name: 'Mark resolved' }).click();
  await expect(reports.getByText('Accepted now.')).toBeVisible();
  await expect(reports.getByRole('button')).toHaveCount(0);
  await review.getByRole('link', { name: 'Questions', exact: true }).click();
  await review.getByRole('button', { name: 'Reported questions', exact: true }).click();
  await expect(review.getByRole('main').getByRole('listitem')).toHaveCount(0);
  await context.close();
});

test('a Moderator creates a category with a cover, features it, and moves its questions before deleting it', async ({ page }) => {
  await page.goto('/?page=play');
  await expect(heading(page, 'Choose a category')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Manage categories' })).toHaveCount(0);
  await signIn(page, 'reportjudge');
  await page.reload();
  await page.getByRole('button', { name: 'Manage categories' }).click();
  const manager = page.getByRole('dialog', { name: 'Manage categories' });
  await expect(manager.getByRole('listitem')).toHaveCount(4);
  await expectGoodPage(page, 'the categories to manage');

  await manager.getByRole('button', { name: 'New category' }).click();
  const form = page.getByRole('dialog', { name: 'New category' });
  await form.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(form.getByText('Name is required.', { exact: true })).toBeVisible();
  await form.getByRole('textbox', { name: 'Name', exact: true }).fill('Ships');
  await form.getByRole('textbox', { name: 'Short name' }).fill('space');
  await form.getByRole('textbox', { name: 'Description' }).fill('What flies.');
  await form.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(form.getByText('Short name already exists.')).toBeVisible();
  await form.getByRole('textbox', { name: 'Short name' }).fill('ships');
  await form.getByRole('button', { name: 'Upload an image' }).click();
  const upload = page.getByRole('dialog', { name: 'Upload an image' });
  await upload.getByLabel('Image file').setInputFiles({ name: 'ship.png', mimeType: 'image/png', buffer: PNG });
  await upload.getByLabel('Image description').fill('A red ship');
  await upload.getByRole('button', { name: 'Upload an image' }).click();
  await expect(upload).toHaveCount(0);
  await expect(form.getByRole('textbox', { name: 'Image description' })).toHaveValue('A red ship');
  await expectGoodPage(page, 'the form of a category');
  await form.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(form).toHaveCount(0);
  await expect(manager.getByText('Category created.')).toBeVisible();

  await manager.getByRole('button', { name: 'Edit Ships' }).click();
  const edit = page.getByRole('dialog', { name: 'Edit Ships' });
  await edit.getByRole('textbox', { name: 'Short name' }).fill('vessels');
  await expect(edit.getByText('/?category=ships')).toBeVisible();
  await edit.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(manager.getByText('Category saved.')).toBeVisible();

  await manager.getByRole('button', { name: 'Feature Écussons on the home page' }).click();
  await expect(manager.getByRole('listitem').filter({ hasText: 'Écussons' })).toContainText('Featured on the home page');
  await manager.getByRole('button', { name: 'Delete Écussons' }).click();
  await expect(manager.getByText(/still has 1 questions/)).toBeVisible();
  await manager.getByRole('button', { name: 'Move the questions of Écussons' }).click();
  const move = page.getByRole('dialog', { name: 'Move the questions of Écussons' });
  await expectNoAxeViolations(page, 'moving the questions');
  await move.getByRole('combobox', { name: 'Move to' }).selectOption({ label: 'Ships' });
  await move.getByRole('button', { name: 'Move the questions of Écussons' }).click();
  await expect(manager.getByText('1 questions moved to Ships.')).toBeVisible();
  await manager.getByRole('button', { name: 'Delete Écussons' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete Écussons' }).click();
  await expect(manager.getByText('Category deleted.')).toBeVisible();
  await expect(manager.getByRole('listitem')).toHaveCount(4);
  await manager.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('link', { name: 'Ships' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Écussons' })).toHaveCount(0);
});
