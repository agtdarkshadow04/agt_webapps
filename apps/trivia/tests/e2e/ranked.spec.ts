import type { Page } from '@playwright/test';
import { ADMIN_STATE } from '@agt/core/testing/browser';
import { expect, expectGoodPage, expectNoAxeViolations, test } from './fixtures';
import { CSRF, createPlayer, heading, number, signIn } from './players';
import { seedQuestions, seedSeasons } from './seed';

test.beforeAll(seedQuestions);

const submit = (page: Page) => page.getByRole('button', { name: 'Submit answer' });

async function answer(page: Page, name: 'Right' | 'Wrong', place: number) {
  await expect(page.getByText(`Question ${place} of 3`)).toBeVisible();
  await expect(heading(page, /^Space question/)).toBeFocused();
  await page.getByRole('radio', { name, exact: true }).check();
  await submit(page).click();
}

test('a visitor sees the rules and is asked to sign in', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('banner').getByRole('link', { name: 'Ranked' }).click();
  await expect(heading(page, 'Ranked mode')).toBeFocused();
  await expect(page).toHaveURL(/\?page=ranked$/);
  await expect(page.getByText('Answer 3 questions from across the categories, 20 seconds each.')).toBeVisible();
  await expect(page.getByText('No one is on the ranked board yet.')).toBeVisible();
  await expectGoodPage(page, 'Ranked mode for a visitor');
  await page.getByText('Sign in to play ranked runs').locator('..').getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\?page=login$/);
});

test('a member plays runs, and appears on the board only when they choose to', async ({ browser, page }) => {
  await createPlayer(browser, 'ranked.player');
  await signIn(page, 'ranked.player');
  await page.goto('/');
  await page.getByRole('banner').getByRole('link', { name: 'Ranked' }).click();
  await expect(page.getByText('Runs to finish before you’re ranked: 3')).toBeVisible();
  await page.getByRole('button', { name: 'Start ranked run' }).click();
  await expect(page.getByText(/^\d+ s left$/)).toBeVisible();
  await expectGoodPage(page, 'a ranked question');
  await answer(page, 'Right', 1);
  await expect(page.getByText('Answer received.')).toBeVisible();
  await expect(page.getByText(/correct/i)).toHaveCount(0);

  // Leaving asks first, and the run goes on without the member.
  await page.goBack();
  const leave = page.getByRole('alertdialog', { name: 'Leave this ranked run?' });
  await expectNoAxeViolations(page, 'the question before leaving');
  await leave.getByRole('button', { name: 'Keep playing' }).click();
  await page.getByRole('banner').getByRole('link', { name: 'My scores' }).click();
  await leave.getByRole('button', { name: 'Leave run' }).click();
  await expect(heading(page, 'My scores')).toBeFocused();
  await page.getByRole('banner').getByRole('link', { name: 'Ranked' }).click();
  await expect(page.getByText('You have a run in progress.', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Continue your run' }).click();
  await answer(page, 'Wrong', 2);
  // With the keyboard alone.
  await expect(page.getByText('Question 3 of 3')).toBeVisible();
  await expect(heading(page, /^Space question/)).toBeFocused();
  await page.keyboard.press('a');
  await page.keyboard.press('Enter');

  await expect(heading(page, 'Your totals')).toBeFocused();
  await expect(number(page, 'Correct')).toHaveText(/^[12] of 3$/);
  await expect(number(page, 'Change')).toHaveText('Your first rating');
  await expectGoodPage(page, 'the totals of a run');
  await page.getByRole('button', { name: 'Ranked board' }).click();
  await expect(heading(page, 'Ranked mode')).toBeFocused();
  await expect(number(page, 'Runs')).toHaveText('1');

  const board = page.getByRole('region', { name: 'Ranked board' });
  await expect(board.getByRole('listitem')).toHaveCount(0);
  await page.getByRole('checkbox', { name: 'Show me publicly' }).check();
  await expect(page.getByText('You now appear publicly on the ranked board.')).toBeVisible();
  await expect(board.getByRole('heading', { name: 'Provisional' })).toBeVisible();
  await expect(board.getByRole('listitem')).toContainText('ranked.player');
  await page.getByRole('checkbox', { name: 'Show me publicly' }).uncheck();
  await expect(board.getByRole('listitem')).toHaveCount(0);
});

test('the board, the Hall of Fame, the home page and My scores show the season', async ({ browser, page }) => {
  await createPlayer(browser, 'season.player');
  seedSeasons('season.player');
  await signIn(page, 'season.player');
  await page.goto('/?page=ranked');
  const board = page.getByRole('region', { name: 'Ranked board' });
  await expect(board.getByText(/^Season Spring, until /)).toBeVisible();
  await expect(board.getByRole('listitem')).toContainText(['season.player']);
  await expect(board.getByRole('listitem')).toContainText('Runs: 3 · Accuracy: 67%');
  await expect(number(page, 'Rank')).toHaveText('1');
  await expect(page.getByRole('region', { name: 'Hall of Fame' }).getByRole('region', { name: 'Winter' }).getByRole('listitem')).toContainText('1,100');
  await expectGoodPage(page, 'the board of a season');

  await page.goto('/');
  await expect(page.getByRole('region', { name: 'Ranked board' }).getByRole('listitem')).toContainText('season.player');
  await expectGoodPage(page, 'the home page with the ranked board');
  await page.goto('/?page=scores');
  const mine = page.getByRole('region', { name: 'Ranked mode' });
  await expect(mine.getByRole('listitem')).toHaveText([/^100 points · 2 of 3 correct/, /^200 points/, /^300 points/]);
  await expect(mine.getByText('Your rating, rank and runs are this season’s: Spring.')).toBeVisible();
  await expectGoodPage(page, 'My scores with ranked runs');
});

test.describe('the time', () => {
  async function setSeconds(browser: Parameters<typeof createPlayer>[0], seconds: number) {
    const context = await browser.newContext({ storageState: ADMIN_STATE });
    const response = await context.request.put('/api/admin/settings', { headers: CSRF, data: { values: { 'ranked.secondsPerQuestion': seconds } } });
    expect(response.status(), await response.text()).toBe(200);
    await context.close();
  }
  test.beforeAll(({ browser }) => setSeconds(browser, 5));
  test.afterAll(({ browser }) => setSeconds(browser, 20));

  test('runs out for a question without an answer, and sends one that is chosen', async ({ browser, page }) => {
    await createPlayer(browser, 'slow.player');
    await signIn(page, 'slow.player');
    await page.goto('/?page=ranked');
    await page.getByRole('button', { name: 'Start ranked run' }).click();
    await expect(page.getByText('Question 1 of 3')).toBeVisible();
    await expect(page.getByText('Time’s up: that question scores nothing.')).toBeVisible({ timeout: 8000 });
    await expect(submit(page)).toBeDisabled();
    await expect(page.getByText('Question 2 of 3')).toBeVisible();
    await page.getByRole('radio', { name: 'Right', exact: true }).check();
    await expect(page.getByText('Answer received.')).toBeVisible({ timeout: 8000 });
    await answer(page, 'Right', 3);
    await expect(number(page, 'Correct')).toHaveText('2 of 3');
  });
});
