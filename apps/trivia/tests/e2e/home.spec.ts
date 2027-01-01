import type { Browser, Page } from '@playwright/test';
import { ADMIN_STATE } from '@agt/core/testing/browser';
import { expect, expectGoodPage, expectNoAxeViolations, test } from './fixtures';
import { seedQuestions } from './seed';

test.beforeAll(seedQuestions);

const CSRF = { 'x-agt-request': '1' };
const PASSWORD = 'member password 1234';

async function createPlayer(browser: Browser, username: string) {
  const context = await browser.newContext({ storageState: ADMIN_STATE });
  const response = await context.request.post('/api/admin/members', { headers: CSRF, data: { username, displayName: username, role: 'Player', password: PASSWORD } });
  const text = await response.text();
  // A worker that runs again finds the member of the first run.
  if (response.status() !== 201) expect(text).toContain('"code":"duplicate"');
  await context.close();
}
async function signIn(page: Page, username: string) {
  const response = await page.request.post('/api/member/login', { headers: CSRF, data: { username, password: PASSWORD } });
  expect(response.status(), await response.text()).toBe(200);
}

const heading = (page: Page, name: string | RegExp) => page.getByRole('heading', { level: 1, name });
const number = (page: Page, name: string) => page.locator('.numbers > div').filter({ has: page.getByRole('term').getByText(name, { exact: true }) }).getByRole('definition');

/** Answers the question shown, one of the category Space, and goes on. */
async function answer(page: Page, name: 'Right' | 'Wrong') {
  await expect(heading(page, /^Space question/)).toBeFocused();
  await page.getByRole('radio', { name, exact: true }).check();
  await page.getByRole('button', { name: 'Lock answer' }).click();
  await page.getByRole('button', { name: /^(Next question|View results)$/ }).click();
}

test('the home page leads to the challenge of today, a category and what is new', async ({ page }) => {
  await page.goto('/');
  await expect(heading(page, 'Test your knowledge of the galaxy')).toBeFocused();
  const cards = page.getByRole('main').getByRole('heading', { level: 2 });
  await expect(cards.first()).toHaveText('Daily Challenge');
  await expect(page.getByText('5 questions, the same for everyone today.')).toBeVisible();
  await expect(page.getByText('Today’s category')).toBeVisible();
  await expect(number(page, 'Questions')).toHaveText('20');
  await expect(number(page, 'Categories')).toHaveText('3');
  const recent = page.getByRole('region', { name: 'Recently approved questions' }).getByRole('listitem');
  await expect(recent).toHaveCount(5);
  await expectGoodPage(page, 'the home page');

  await recent.first().getByRole('link').click();
  await expect(page).toHaveURL(/\?category=/);
  await page.goBack();
  await page.getByRole('link', { name: 'Browse every category' }).click();
  await expect(heading(page, 'Choose a category')).toBeFocused();
  await expect(page).toHaveURL(/\?page=play$/);
});

test.describe('a visitor', () => {
  test.use({ permissions: ['clipboard-read', 'clipboard-write'] });
  test('plays the Daily Challenge, shares it, and leaves nothing behind', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('link', { name: 'Daily Challenge' }).click();
    await expect(heading(page, 'Today’s challenge')).toBeFocused();
    await expect(page).toHaveURL(/\?page=daily$/);
    await expect(page.getByText('Sign in to keep your result and build a streak.')).toBeVisible();
    await expectGoodPage(page, 'the Daily Challenge');
    await page.getByRole('button', { name: 'Start today’s challenge' }).click();
    await expect(page.getByText('Question 1 of 5')).toBeVisible();
    await expectGoodPage(page, 'a question of the Daily Challenge');
    await answer(page, 'Right');
    // Only a visitor has something to lose.
    await page.goBack();
    await page.getByRole('alertdialog', { name: 'Leave this quiz?' }).getByRole('button', { name: 'Keep playing' }).click();
    for (const name of ['Wrong', 'Right', 'Right', 'Right'] as const) await answer(page, name);

    await expect(heading(page, 'Today’s challenge is done')).toBeFocused();
    await expect(page.getByText('You got 4 of 5 right.')).toBeVisible();
    await expect(page.getByRole('img', { name: 'Your answers in order: 4 of 5 right' })).toHaveText('🟩🟥🟩🟩🟩');
    await expect(page.getByText(/^The next challenge starts .+\.$/)).toBeVisible();
    await page.getByText('Review your answers').click();
    await expect(page.getByText('You chose: Wrong')).toBeVisible();
    await expectGoodPage(page, 'the result of the Daily Challenge');
    await page.getByRole('button', { name: 'Share result' }).click();
    await expect(page.getByText('Copied to the clipboard.')).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText()))
      .toMatch(/^AGT Galactic Trivia Daily Challenge \d{4}-\d\d-\d\d: 4\/5 🟩🟥🟩🟩🟩 http:\/\/.*\/\?page=daily$/);
    await page.reload();
    await expect(page.getByRole('button', { name: 'Start today’s challenge' })).toBeVisible();
  });
});

test('a member goes on with their one attempt, and builds a streak', async ({ browser, page }) => {
  await createPlayer(browser, 'daily.player');
  await signIn(page, 'daily.player');
  await page.goto('/?page=daily');
  await expect(number(page, 'Current streak')).toHaveText('0');
  await page.getByRole('button', { name: 'Start today’s challenge' }).click();
  await answer(page, 'Right');
  await expect(page.getByText('Question 2 of 5')).toBeVisible();
  // Nothing is lost, so nothing is asked.
  await page.getByRole('banner').getByRole('link', { name: 'AGT Galactic Trivia' }).click();
  await page.getByRole('link', { name: 'Daily Challenge' }).click();
  await expect(page.getByRole('img', { name: 'Your answers in order: 1 of 1 right' })).toBeVisible();
  await page.getByRole('button', { name: 'Continue today’s challenge' }).click();
  await expect(page.getByText('Question 1 of 4')).toBeVisible();
  for (const name of ['Wrong', 'Right', 'Right', 'Right'] as const) await answer(page, name);
  await expect(page.getByText('You got 4 of 5 right.')).toBeVisible();
  await expect(number(page, 'Current streak')).toHaveText('1');

  await page.reload();
  await expect(heading(page, 'Today’s challenge is done')).toBeVisible();
  await expect(page.getByText('Review your answers')).toHaveCount(0);
  await expectGoodPage(page, 'the finished Daily Challenge');
  await page.goto('/');
  await expect(page.getByText('Done for today: 4 of 5 right.')).toBeVisible();
});

test('a member’s results are kept, counted and cleared', async ({ browser, page }) => {
  await createPlayer(browser, 'score.player');
  await signIn(page, 'score.player');
  await page.goto('/');
  await page.getByRole('banner').getByRole('link', { name: 'My scores' }).click();
  await expect(heading(page, 'My scores')).toBeFocused();
  await expect(page.getByText('You have no saved scores yet.', { exact: false })).toBeVisible();
  await expectGoodPage(page, 'My scores without a result');

  await page.goto('/?category=emblems');
  for (const [name, round] of [['HTF', 1], ['AGT', 2]] as const) {
    if (round === 1) await page.getByRole('button', { name: /Full quiz/ }).click();
    else await page.getByRole('button', { name: 'Replay category' }).click();
    await page.getByRole('radio', { name }).check();
    await page.getByRole('button', { name: 'Lock answer' }).click();
    await page.getByRole('button', { name: 'View results' }).click();
    await expect(page.getByText('Saved to your history.')).toBeVisible();
  }
  await expectGoodPage(page, 'a saved result');
  await page.goto('/?category=emblems');
  await expect(page.getByText('Your best: 100% · Plays: 2')).toBeVisible();
  await page.goto('/?page=play');
  await expect(page.getByRole('listitem').filter({ hasText: 'Écussons' })).toContainText('Your best: 100% · Plays: 2');

  await page.goto('/?page=scores');
  await expect(number(page, 'Best')).toHaveText('100%');
  await expect(number(page, 'Average')).toHaveText('50%');
  await expect(page.getByRole('img', { name: 'Last 2 results: from 0% to 100%' })).toBeVisible();
  const history = page.getByRole('region', { name: 'History' });
  await expect(history.getByRole('listitem')).toHaveText([/1 of 1 correct · 100%/, /0 of 1 correct · 0%/]);
  await expectGoodPage(page, 'My scores');
  await page.getByRole('button', { name: 'Clear history' }).click();
  const question = page.getByRole('alertdialog', { name: 'Clear your score history?' });
  await expectNoAxeViolations(page, 'the question before clearing');
  await question.getByRole('button', { name: 'Clear history' }).click();
  await expect(page.getByText('Your score history was cleared.')).toBeVisible();
  await expect(history.getByRole('listitem')).toHaveCount(0);
});

test('My scores asks a visitor to sign in', async ({ page }) => {
  await page.goto('/?page=scores');
  await expect(page.getByText('Sign in to keep your scores in your own history.')).toBeVisible();
  await expect(page.getByRole('banner').getByRole('link', { name: 'My scores' })).toHaveCount(0);
});

test.describe('a result that could not be saved', () => {
  // The browser reports the failure itself.
  test.use({ pageProblems: async ({ page: _page }, use) => use([]) });
  test('is sent again on request', async ({ browser, page }) => {
    await createPlayer(browser, 'retry.player');
    await signIn(page, 'retry.player');
    await page.route('**/api/member/results', (route) => route.abort());
    await page.goto('/?category=emblems');
    await page.getByRole('button', { name: /Full quiz/ }).click();
    await page.getByRole('radio', { name: 'AGT' }).check();
    await page.getByRole('button', { name: 'Lock answer' }).click();
    await page.getByRole('button', { name: 'View results' }).click();
    await expect(page.getByText(/^Your score could not be saved: /)).toBeVisible();
    await page.unroute('**/api/member/results');
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByText('Saved to your history.')).toBeVisible();
  });
});
