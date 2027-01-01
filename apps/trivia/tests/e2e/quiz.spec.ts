import type { Page } from '@playwright/test';
import { expect, expectGoodPage, expectNoAxeViolations, test } from './fixtures';
import { seedQuestions } from './seed';

test.beforeAll(seedQuestions);

const heading = (page: Page, name: string | RegExp) => page.getByRole('heading', { level: 1, name });
const lock = (page: Page) => page.getByRole('button', { name: 'Lock answer' }).click();
const next = (page: Page) => page.getByRole('button', { name: /^(Next question|View results)$/ }).click();

test('the categories are found by words, and only what can be played is opened', async ({ page }) => {
  await page.goto('/?page=play');
  await expect(heading(page, 'Choose a category')).toBeFocused();
  const cards = page.getByRole('main').getByRole('listitem');
  await expect(cards.getByRole('heading')).toHaveText(['Space', 'Every type', 'Écussons', 'Coming soon']);
  await expect(cards.nth(0)).toContainText('Questions available: 12');
  await expect(cards.nth(3)).toContainText('No questions yet');
  await expectGoodPage(page, 'the categories');

  const search = page.getByRole('searchbox', { name: 'Find a category' });
  await search.fill('ecussons pict');
  await expect(cards.getByRole('heading')).toHaveText(['Écussons']);
  await search.fill('warp');
  await expect(page.getByText('No category matches “warp”.')).toBeVisible();
  await search.press('Enter');
  await expect(page).toHaveURL(/\?page=play&q=warp$/);
  await page.goBack();
  await expect(cards).toHaveCount(4);

  await page.getByRole('link', { name: 'Coming soon' }).click();
  await expect(page.getByText('The category “soon” has no questions yet. Choose another one below.')).toBeVisible();
  await expect(heading(page, 'Choose a category')).toBeVisible();
  await page.goto('/?category=nowhere');
  await expect(page.getByText('There is no category “nowhere”. Choose one below.')).toBeVisible();
  await expect(page).toHaveURL(/\?page=play$/);
});

test('a quiz is played by keyboard, from its link to its result', async ({ page }) => {
  await page.goto('/?category=sPaCe');
  await expect(heading(page, 'Space')).toBeVisible();
  await expect(page).toHaveURL(/\?category=Space$/);
  await expect(page.getByRole('button', { name: /quiz/ })).toHaveText([/Short quiz.*up to 10/, /Full quiz.*all 12/]);
  await expectGoodPage(page, 'the choice of a length');
  await page.getByRole('button', { name: /Short quiz/ }).press('Enter');

  for (let index = 1; index <= 10; index += 1) {
    await expect(page.getByText(`Question ${index} of 10`)).toBeVisible();
    await expect(heading(page, /^Space question/)).toBeFocused();
    await expect(page.getByRole('button', { name: 'Lock answer' })).toBeDisabled();
    const answers = await page.getByRole('radio').evaluateAll((inputs) => inputs.map((input) => input.closest('label')!.querySelector('[lang=en]')!.textContent));
    const pick = index === 1 ? answers.indexOf('Wrong') : answers.indexOf('Right');
    await page.keyboard.press(index % 2 ? 'abc'[pick] : String(pick + 1));
    await expect(page.getByRole('radio').nth(pick)).toBeFocused();
    await expect(page.getByRole('radio').nth(pick)).toBeChecked();
    if (index === 1) await expectGoodPage(page, 'a question');
    await page.keyboard.press('Enter');
    const go = page.getByRole('button', { name: index === 10 ? 'View results' : 'Next question' });
    await expect(go).toBeFocused();
    await expect(page.getByText(index === 1 ? 'The correct answer: Right' : 'Your score has been updated.')).toBeVisible();
    if (index === 1) {
      await expect(page.getByText('Your answer: incorrect')).toBeVisible();
      await expectGoodPage(page, 'an answered question');
    }
    await page.keyboard.press('Enter');
  }

  await expect(heading(page, 'Galactic Cartographer')).toBeFocused();
  await expect(page.getByRole('img', { name: '9 of 10 correct, 90%' })).toBeVisible();
  await page.getByText('Review your answers').click();
  await expect(page.getByText('You chose: Wrong')).toBeVisible();
  await expectGoodPage(page, 'the result');
  await page.getByRole('button', { name: 'Replay category' }).click();
  await expect(page.getByText('Question 1 of 10')).toBeVisible();
});

test.describe('the result', () => {
  test.use({ permissions: ['clipboard-read', 'clipboard-write'] });
  test('can be shared as a text with a link', async ({ page }) => {
    await page.goto('/?category=emblems');
    await page.getByRole('button', { name: /Full quiz/ }).click();
    await expect(page.getByRole('img', { name: 'The emblem of the Alliance' })).toBeVisible();
    await page.getByRole('radio', { name: 'AGT' }).check();
    await expectGoodPage(page, 'a question with an image');
    await lock(page);
    await next(page);
    await page.getByRole('button', { name: 'Share result' }).click();
    await expect(page.getByText('Copied to the clipboard.')).toBeVisible();
    const text = await page.evaluate(() => navigator.clipboard.readText());
    expect(text).toMatch(/^AGT Galactic Trivia – Écussons: 1\/1 \(100%\) – Atlas Archivist http:\/\/.*\/\?category=emblems$/);
  });
});

test('leaving a quiz asks first, by a link and by Back', async ({ page }) => {
  await page.goto('/?page=play');
  await page.getByRole('link', { name: 'Space' }).click();
  await page.getByRole('button', { name: /Full quiz/ }).click();
  // Nothing is lost before the first answer.
  await page.goBack();
  await expect(heading(page, 'Choose a category')).toBeVisible();

  await page.getByRole('link', { name: 'Space' }).click();
  await page.getByRole('button', { name: /Full quiz/ }).click();
  await expect(heading(page, /^Space question/)).toBeFocused();
  // A key pressed in a dialog chooses no answer.
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.keyboard.press('b');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('radio', { checked: true })).toHaveCount(0);
  await heading(page, /^Space question/).focus();
  await page.keyboard.press('a');
  await lock(page);
  await expect(page.getByRole('button', { name: 'Next question' })).toBeFocused();
  const question = page.getByRole('alertdialog', { name: 'Leave this quiz?' });
  for (const leave of [() => page.goBack(), () => page.getByRole('link', { name: 'Categories' }).click()]) {
    await leave();
    await expect(question).toBeVisible();
    await expectNoAxeViolations(page, 'the question before leaving');
    await question.getByRole('button', { name: 'Keep playing' }).click();
    await expect(page.getByText('Question 1 of 12')).toBeVisible();
    await expect(page).toHaveURL(/category=Space$/);
  }
  await page.goBack();
  await question.getByRole('button', { name: 'Leave quiz' }).click();
  await expect(heading(page, 'Choose a category')).toBeVisible();
  await expect(page).toHaveURL(/\?page=play$/);
});

/** What to do with each type of question, and what the page says after the answer. */
const PLAY: Record<string, { answer: (page: Page) => Promise<void>; feedback: string[] }> = {
  'Which of these are gas giants?': {
    answer: async (page) => {
      await page.getByRole('checkbox', { name: 'Jupiter' }).check();
      await page.getByRole('checkbox', { name: 'Saturn' }).check();
    },
    feedback: ['Correct!', 'Did you know?', '<script>alert(1)</script>', 'Source: example.org'],
  },
  'The Atlas is red.': { answer: (page) => page.getByRole('radio', { name: 'False' }).check(), feedback: ['The correct answer: True'] },
  'How fast does a dropped stone gain speed?': {
    answer: async (page) => {
      const field = page.getByLabel('Your answer in m/s²');
      await field.fill('fast');
      await expect(page.getByText('Type a number, without letters or thousands separators.')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Lock answer' })).toBeDisabled();
      await field.fill('12');
    },
    feedback: ['The correct answer: 9.8 m/s² (anything from 9.7 m/s² to 9.9 m/s² counts)'],
  },
  'Who guides the Travellers?': { answer: (page) => page.getByLabel('Your answer').fill('The Atlas Interfase'), feedback: ['Correct!', 'Counted as “The Atlas Interface”.'] },
  'The The missing word warp drive reaches red stars.': { answer: (page) => page.getByLabel('The missing word').fill('cadmium'), feedback: ['Correct!'] },
  'From the smallest to the largest': {
    answer: async (page) => {
      const items = page.getByRole('list', { name: 'Items in your order' }).getByRole('listitem');
      for (const [position, name] of ['Moon', 'Planet', 'Star', 'Galaxy'].entries()) {
        const up = page.getByRole('button', { name: `Move “${name}” up` });
        while (!(await items.nth(position).textContent())?.includes(name)) await up.press('Enter');
      }
      await page.getByRole('button', { name: 'Move “Galaxy” up' }).press('Enter');
      await expect(page.getByText('“Galaxy” moved to position 3 of 4.')).toBeAttached();
      await expect(page.getByRole('button', { name: 'Move “Galaxy” up' })).toBeFocused();
    },
    feedback: ['The correct order: Moon, Planet, Star, Galaxy', 'Belongs at position 4'],
  },
  'Who does what?': {
    answer: async (page) => {
      await page.getByLabel('Gek').selectOption('Scientists');
      await page.getByLabel('Korvax').selectOption('Scientists');
      await expect(page.getByText('“Gek” no longer has a match.')).toBeAttached();
      await expect(page.getByRole('button', { name: 'Lock answer' })).toBeDisabled();
      await page.getByLabel('Gek').selectOption('Warriors');
      await page.getByLabel('Vy’keen').selectOption('Traders');
    },
    feedback: ['Right match', 'Matches “Warriors”'],
  },
};

test('every type of question is answered in its own way', async ({ page }) => {
  await page.goto('/?category=types');
  await page.getByRole('button', { name: /Full quiz/ }).click();
  const left = new Set(Object.keys(PLAY));
  while (left.size) {
    await expect(page.getByText(`Question ${8 - left.size} of 7`)).toBeVisible();
    const prompt = await page.getByRole('heading', { level: 1 }).evaluate((title) => {
      const field = title.querySelector('input');
      return field ? title.textContent.replace('  ', ` ${field.getAttribute('aria-label')} `) : title.textContent;
    });
    expect(left).toContain(prompt);
    left.delete(prompt);
    const { answer, feedback } = PLAY[prompt];
    await expectGoodPage(page, prompt);
    await answer(page);
    await lock(page);
    for (const text of feedback) await expect(page.getByText(text).first()).toBeVisible();
    await expectGoodPage(page, `${prompt} (answered)`);
    await next(page);
  }
  await expect(page.getByRole('img', { name: '3 of 7 correct, 43%' })).toBeVisible();
  await page.getByText('Review your answers').click();
  await expect(page.getByText('You chose: Gek → Warriors, Korvax → Scientists, Vy’keen → Traders').or(page.getByText(/Gek → Warriors/)).first()).toBeVisible();
  await expectGoodPage(page, 'the review of every type');
});

test('in French, numbers have a comma, and True and False are translated', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('agt_trivia_settings', JSON.stringify({ fontScale: '1x', locale: 'fr', timeZone: 'Auto' })));
  // The first question of the quiz is the one this test wants.
  for (const [type, play] of [
    ['numeric', () => page.getByLabel(/m\/s²$/).fill('9,8')],
    ['true_false', () => page.getByRole('radio', { name: 'Vrai' }).check()],
  ] as const) {
    await page.route('**/quiz?length=all', async (route) => {
      const response = await route.fetch();
      const quiz = await response.json();
      await route.fulfill({ response, json: { ...quiz, questions: quiz.questions.filter((question: { type: string }) => question.type === type) } });
    });
    await page.goto('/?category=types');
    await page.getByRole('button', { name: /Quiz complet/ }).click();
    await expect(page.getByText('Question 1 sur 1')).toBeVisible();
    await play();
    await page.getByRole('button', { name: 'Valider' }).click();
    await expect(page.getByText('Votre score a été mis à jour.')).toBeVisible();
  }
});

test.describe('a question that is withdrawn, or a check that fails', () => {
  // The browser reports the failures itself.
  test.use({ pageProblems: async ({ page: _page }, use) => use([]) });
  test('costs the player nothing', async ({ page }) => {
    await page.goto('/?category=emblems');
    await page.getByRole('button', { name: /Full quiz/ }).click();
    await page.getByRole('radio', { name: 'AGT' }).check();
    await page.route('**/api/quiz/check', (route) => route.abort(), { times: 1 });
    await lock(page);
    await expect(page.getByText(/^The answer could not be checked: .*Choose Lock answer to try again\.$/)).toBeVisible();
    await expect(page.getByRole('radio', { name: 'AGT' })).toBeChecked();
    await page.route('**/api/quiz/check', (route) => route.fulfill({ status: 404, json: { error: 'not_found', message: 'Gone.' } }), { times: 1 });
    await lock(page);
    await expect(page.getByText('This question was withdrawn while you played')).toBeVisible();
    await next(page);
    await expect(page.getByRole('img', { name: '0 of 0 correct, 0%' })).toBeVisible();
  });
});
