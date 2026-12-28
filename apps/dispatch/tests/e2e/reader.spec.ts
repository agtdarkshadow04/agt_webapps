import type { Browser, Page } from '@playwright/test';
import { ADMIN_STATE, WIDTHS, expect, expectNoAxeViolations, hasHorizontalScroll, test } from './fixtures';
import { daysAgo, deleteArticles, seedArticles } from './seed';

// The reading page of the core: the title bar, the action bar, the contents pane with the current heading marked, and
// addresses that name a heading. On a phone the pane starts closed and closes again once a heading is chosen.

const PARAGRAPH = `${'The survey teams walked the ridge at dawn and mapped every cave they found. '.repeat(8)}\n\n`;
const BODY = [
  `${PARAGRAPH}## What the teams *found*\n\n${PARAGRAPH.repeat(4)}`,
  `### Resources\n\n${PARAGRAPH.repeat(4)}`,
  '```\n## not a heading\n```\n\n',
  `## How to visit\n\n${PARAGRAPH.repeat(4)}`,
  '## What happens next\n\nSoon.\n\n### Join the build\n\nAsk for a plot.\n',
].join('');

let ids: { long: string; plain: string };

test.beforeAll(() => {
  const [long, plain] = seedArticles([
    { title: 'E2E survey of the Northern ridge', releaseDate: daysAgo(400), location: 'Euclid', body: BODY },
    { title: 'E2E note without headings', releaseDate: daysAgo(401), body: 'Just text.' },
  ]);
  ids = { long, plain };
});

test.afterAll(() => deleteArticles([ids.long, ids.plain]));

const contents = (page: Page) => page.getByRole('navigation', { name: 'Contents' });
const toggle = (page: Page) => page.getByRole('button', { name: 'Contents' });
const current = (page: Page) => contents(page).locator('[aria-current="true"]');

/** Expects a heading just below whatever stays at the top of the window. */
async function expectAtTop(page: Page, name: string) {
  await expect.poll(async () => {
    const bar = await page.locator('.action-bar').boundingBox();
    const header = await page.locator('.site-header').boundingBox();
    const heading = await page.getByRole('heading', { name, exact: true }).boundingBox();
    const covered = Math.max(header!.y + header!.height, bar!.y + bar!.height);
    return heading!.y >= covered && heading!.y < covered + 60;
  }, { message: `${name} is just below the header` }).toBe(true);
}

async function expectNoScroll(page: Page, label: string) {
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    expect(await hasHorizontalScroll(page), `${label} at ${width}px`).toBe(false);
  }
  await page.setViewportSize({ width: 1280, height: 900 });
}

test('the contents list a text\'s headings, lead to them and mark the one being read', async ({ page, pageProblems }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`/?article=${ids.long}`);
  const title = page.getByRole('heading', { level: 1, name: 'E2E survey of the Northern ridge' });
  await expect(title).toBeFocused();
  expect(await title.evaluate((element) => getComputedStyle(element).textTransform), 'the title keeps its author\'s capitals').toBe('none');

  await expect(contents(page).getByRole('link')).toHaveText(['What the teams found', 'Resources', 'How to visit', 'What happens next', 'Join the build']);
  // Nested as in the text.
  await expect(contents(page).locator('ol ol').getByRole('link')).toHaveText(['Resources', 'Join the build']);
  await expect(current(page)).toHaveCount(0);

  await contents(page).getByRole('link', { name: 'How to visit' }).click();
  await expect(page).toHaveURL(/#section-how-to-visit$/);
  await expectAtTop(page, 'How to visit');
  await expect(current(page)).toHaveText('How to visit');
  await expect(contents(page), 'the pane stays in view').toBeInViewport({ ratio: 1 });

  // The last headings cannot reach the top: the chosen one is marked, and otherwise the last.
  await contents(page).getByRole('link', { name: 'What happens next' }).click();
  await expect(current(page)).toHaveText('What happens next');
  await contents(page).getByRole('link', { name: 'Join the build' }).click();
  await expect(current(page)).toHaveText('Join the build');
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(current(page)).toHaveCount(0);

  // Back follows the headings without loading the article again.
  await page.evaluate(() => { document.querySelector<HTMLElement>('.reader')!.dataset.kept = 'yes'; });
  await page.goBack();
  await expect(page).toHaveURL(/#section-what-happens-next$/);
  await expect(page.locator('.reader')).toHaveAttribute('data-kept', 'yes');

  // Pinned, the action bar stays, and a chosen heading stops below it.
  await page.getByRole('button', { name: 'Pin the toolbar' }).click();
  await contents(page).getByRole('link', { name: 'Resources' }).click();
  await expect(page.locator('.action-bar')).toHaveClass(/is-stuck/);
  await expectAtTop(page, 'Resources');
  await expect(current(page)).toHaveText('Resources');
  await expectNoAxeViolations(page, 'an article with its contents');

  // Closed, the pane takes no space.
  const text = page.locator('.article-text');
  const beside = (await text.boundingBox())!.x;
  await toggle(page).click();
  await expect(contents(page)).toHaveCount(0);
  await expect(toggle(page)).toHaveAttribute('aria-pressed', 'false');
  expect((await text.boundingBox())!.x).toBeLessThan(beside);
  await toggle(page).click();
  await expect(contents(page)).toBeVisible();
  await expectNoScroll(page, 'an article with its contents');
  expect(pageProblems).toEqual([]);
});

test('an address that names a heading opens there, and a text without headings has no contents', async ({ page }) => {
  await page.goto(`/?article=${ids.long}#section-how-to-visit`);
  await expectAtTop(page, 'How to visit');
  await expect(current(page)).toHaveText('How to visit');

  await page.goto(`/?article=${ids.plain}`);
  await expect(page.getByText('Just text.')).toBeVisible();
  await expect(toggle(page)).toHaveCount(0);
  await expect(contents(page)).toHaveCount(0);
});

test('on a phone the contents start closed and close once a heading is chosen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await page.goto(`/?article=${ids.long}`);
  await expect(toggle(page)).toHaveAttribute('aria-pressed', 'false');
  await expect(contents(page)).toHaveCount(0);
  await toggle(page).click();
  await expectNoAxeViolations(page, 'the contents on a phone');
  await contents(page).getByRole('link', { name: 'How to visit' }).click();
  await expect(contents(page)).toHaveCount(0);
  await expectAtTop(page, 'How to visit');

  // 300 px with 2× text (UI-12, A11Y-6).
  await page.evaluate(() => window.localStorage.setItem('agt_dispatch_settings', JSON.stringify({ fontScale: '2x', locale: 'en', timeZone: 'Auto' })));
  await page.setViewportSize({ width: 300, height: 900 });
  await page.reload();
  await toggle(page).click();
  await expect(contents(page)).toBeVisible();
  expect(await hasHorizontalScroll(page), 'the contents at 300px with 2× text').toBe(false);
});

async function createReporter(browser: Browser, username: string, password: string) {
  const context = await browser.newContext({ storageState: ADMIN_STATE });
  const response = await context.request.post('/api/admin/members', {
    headers: { 'x-agt-request': '1' }, data: { username, displayName: username, role: 'Reporter', securityLevel: 0, password },
  });
  expect(response.status(), await response.text()).toBe(201);
  await context.close();
}

test('a footnote in the preview leads to its note without losing the text being written', async ({ page, browser }) => {
  const username = `reader.reporter.${Date.now().toString(36)}`;
  const password = 'reader e2e password 1';
  await createReporter(browser, username, password);
  const signedIn = await page.request.post('/api/member/login', { headers: { 'x-agt-request': '1' }, data: { username, password } });
  expect(signedIn.status()).toBe(200);
  await page.goto('/?page=write');
  const body = page.getByRole('textbox', { name: 'Text' });
  await body.fill('## A claim\n\nIt is so.[^1]\n\n[^1]: The source.');
  if (await page.getByRole('button', { name: 'Show preview' }).isVisible()) await page.getByRole('button', { name: 'Show preview' }).click();
  await page.locator('.write-preview').getByRole('link', { name: '1', exact: true }).click();
  await expect(page).toHaveURL(/#user-content-fn-1$/);
  await expect(body).toHaveValue('## A claim\n\nIt is so.[^1]\n\n[^1]: The source.');
});
