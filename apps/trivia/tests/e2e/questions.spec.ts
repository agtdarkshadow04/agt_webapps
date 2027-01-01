import { expect, expectGoodPage, expectNoAxeViolations, test } from './fixtures';
import { createPlayer, heading, signIn } from './players';
import { seedQuestions } from './seed';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const PROMPT = 'Which cat sleeps in the hangar?';

test.beforeAll(async ({ browser }) => {
  seedQuestions();
  await createPlayer(browser, 'questionwriter', 'Editor');
  await createPlayer(browser, 'questionjudge', 'Moderator');
});

test('an Editor writes a question, a Moderator rejects it, and it gets into the game', async ({ page, browser }) => {
  await signIn(page, 'questionwriter');
  await page.goto('/');
  await page.getByRole('link', { name: 'Questions', exact: true }).click();
  await expect(heading(page, 'Questions')).toBeFocused();
  await page.getByRole('link', { name: 'New question' }).click();
  await expect(heading(page, 'New question')).toBeVisible();

  await page.getByRole('button', { name: 'Save and submit' }).click();
  await expect(page.getByText('Category is required.')).toBeVisible();
  await expect(page.getByText('Question is required.')).toBeVisible();
  await page.getByRole('combobox', { name: 'Category' }).selectOption({ label: 'Space' });
  await page.getByRole('textbox', { name: 'Question', exact: true }).fill(PROMPT);
  await page.goBack();
  await page.getByRole('alertdialog', { name: 'Leave without saving?' }).getByRole('button', { name: 'Keep editing' }).click();
  await page.getByLabel('Answer A', { exact: true }).fill('The orange one');
  await page.getByLabel('Answer B', { exact: true }).fill('The blue one');
  await page.getByRole('button', { name: 'Add an answer' }).click();
  await page.getByLabel('Answer C', { exact: true }).fill('A dog');
  await page.getByRole('button', { name: 'Remove answer C' }).click();
  await expect(page.getByLabel('Answer C', { exact: true })).toHaveCount(0);

  await page.getByRole('button', { name: 'Upload an image' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Image file').setInputFiles({ name: 'cat.png', mimeType: 'image/png', buffer: PNG });
  await dialog.getByLabel('Image description').fill('A sleeping cat');
  await dialog.getByRole('button', { name: 'Upload an image' }).click();
  await expect(dialog).toHaveCount(0);
  const preview = page.getByRole('region', { name: 'Preview' });
  await expect(preview.getByText(PROMPT)).toBeVisible();
  await expect(preview.getByRole('img', { name: 'A sleeping cat' })).toBeVisible();
  await expect(preview.getByRole('listitem').filter({ hasText: 'The orange one' })).toContainText('Correct answer');
  await expectGoodPage(page, 'the form with an image');

  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page).toHaveURL(/page=write&id=/);
  await expect(page.getByText('No explanation yet')).toBeVisible();
  await page.getByRole('textbox', { name: /^Explanation/ }).fill('Orange cats **love** warm engines.');
  await page.getByRole('button', { name: 'Save and submit' }).click();
  await expect(heading(page, PROMPT)).toBeVisible();
  await expect(page.getByText('Waiting for review', { exact: true })).toBeVisible();
  const address = page.url();

  const context = await browser.newContext();
  const review = await context.newPage();
  await signIn(review, 'questionjudge');
  await review.goto('/');
  await review.getByRole('link', { name: /^Questions/ }).click();
  await review.getByRole('button', { name: /^Moderation/ }).click();
  await expect(review).toHaveURL(/status=pending/);
  await review.getByRole('link', { name: PROMPT }).click();
  await expect(review.getByText('The orange one')).toBeVisible();
  await expectGoodPage(review, 'a question to review');
  await review.getByRole('button', { name: 'Reject' }).click();
  await expectNoAxeViolations(review, 'the rejection');
  await review.getByRole('alertdialog').getByRole('textbox').fill('Name the hangar.');
  await review.getByRole('alertdialog').getByRole('button', { name: 'Reject' }).click();
  await expect(review.getByText('Rejected', { exact: true }).first()).toBeVisible();

  await page.goto('/');
  await page.getByRole('link', { name: /^Questions.*1/ }).click();
  await expect(page.getByText('Name the hangar.')).toBeVisible();
  await page.goto(address);
  await page.getByRole('link', { name: 'Edit' }).click();
  await expect(page.getByText('Name the hangar.')).toBeVisible();
  await page.getByRole('textbox', { name: 'Question', exact: true }).fill(`${PROMPT} Bay 4`);
  await page.getByRole('button', { name: 'Save and submit' }).click();
  await expect(page.locator('.review-history li')).toHaveCount(4);

  await review.goto(address);
  await review.getByRole('button', { name: 'Approve' }).click();
  await expect(review.getByText('Approved', { exact: true }).first()).toBeVisible();
  await page.reload();
  await expect(page.getByText('This question is approved: only Moderators can change it now.')).toBeVisible();

  await review.getByRole('button', { name: 'More actions' }).click();
  await review.getByRole('menuitem', { name: 'Delete' }).click();
  await review.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
  await expect(heading(review, 'Questions')).toBeVisible();
  await expect(review.getByText('Question deleted.')).toBeVisible();
  await context.close();
});

test('every type has its own fields and preview', async ({ page }) => {
  await signIn(page, 'questionwriter');
  await page.goto('/?page=write');
  const preview = page.getByRole('region', { name: 'Preview' });
  await page.getByRole('textbox', { name: 'Question', exact: true }).fill('The ___ sees everything.');
  const pick = (name: string) => page.getByRole('radio', { name, exact: true }).check();

  await pick('True or false');
  await pick('False');
  await expect(preview.getByRole('listitem').filter({ hasText: 'False' })).toContainText('Correct answer');
  await pick('Number');
  await page.getByLabel('Answer', { exact: true }).fill('9.5');
  await page.getByLabel('Tolerance (±)').fill('0.5');
  await expect(preview).toContainText('anything from 9 to 10 counts');
  await pick('Fill in the blank');
  await page.getByLabel('Accepted answer 1', { exact: true }).fill('Atlas');
  await page.getByLabel('Try an answer').fill('the atlas');
  await expect(page.getByText('Counts, as “Atlas”.')).toBeVisible();
  await expectNoAxeViolations(page, 'the accepted answers');
  await pick('Ordering');
  for (const [index, item] of ['one', 'two', 'three'].entries()) await page.getByLabel(`Item ${index + 1}`, { exact: true }).fill(item);
  await page.getByRole('button', { name: 'Move item 3 up' }).click();
  await expect(preview.getByRole('listitem')).toContainText(['one', 'three', 'two']);
  await expectGoodPage(page, 'an ordering form');
  await pick('Matching');
  await page.getByLabel('Item 1', { exact: true }).fill('Korvax');
  await page.getByLabel('Match 1', { exact: true }).fill('Robots');
  await expect(preview).toContainText('Korvax → Robots');
  await expectGoodPage(page, 'a matching form');
});

test('the filters are in the address, and the pages are only for those who write', async ({ page, browser }) => {
  await signIn(page, 'questionjudge');
  await page.goto('/?page=questions');
  await expect(page.getByText(/^Questions: \d+/)).toBeVisible();
  await page.getByRole('button', { name: 'Filters', exact: true }).click();
  await page.getByRole('combobox', { name: 'Status' }).selectOption({ label: 'Approved' });
  await page.getByRole('combobox', { name: 'Category' }).selectOption({ label: 'Space' });
  await expectNoAxeViolations(page, 'the filters');
  await page.getByRole('dialog').getByRole('button', { name: 'Done' }).click();
  await expect(page).toHaveURL(/status=approved&categoryId=/);
  await expect(page.getByText('Questions: 12', { exact: true })).toBeVisible();
  await expectGoodPage(page, 'the filtered questions');

  const context = await browser.newContext();
  const visitor = await context.newPage();
  await visitor.goto('/?page=questions');
  await expect(visitor.getByText('Sign in to write questions.')).toBeVisible();
  await createPlayer(browser, 'questionreader');
  await signIn(visitor, 'questionreader');
  await visitor.goto('/?page=questions');
  await expect(visitor.getByText('Only Editors and Moderators work on questions.')).toBeVisible();
  await expect(visitor.getByRole('link', { name: 'Questions', exact: true })).toHaveCount(0);
  await context.close();
});

test.describe('a question that is not there', () => {
  // The browser reports the 404 in its console.
  test.use({ pageProblems: async ({ page: _page }, use) => use([]) });
  test('says so', async ({ page }) => {
    await signIn(page, 'questionwriter');
    await page.goto('/?question=40000000-0000-4000-8000-000000000001');
    await expect(heading(page, 'Question not found')).toBeFocused();
  });
});
