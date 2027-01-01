import type { Page } from '@playwright/test';
import { ADMIN_STATE, expect, expectGoodPage, hasHorizontalScroll, test } from './fixtures';
import { daysAgo, deleteArticles, seedArticles } from './seed';

// A change of an article that others already have is a private draft until it is saved (agt_webapps#80).

const CSRF = { 'x-agt-request': '1' };
const PASSWORD = 'drafts e2e password 1';
const MEMBERS = [['drafts.reporter', 'Drafts Reporter', 'Reporter'], ['drafts.editor', 'Drafts Editor', 'Editor'], ['drafts.chief', 'Drafts Chief', 'Chief Editor']];
const [REPORTER, EDITOR, CHIEF] = MEMBERS.map(([username]) => username);
const TITLES = ['E2E drafts comet', 'E2E drafts moon', 'E2E drafts station', 'E2E drafts freighter'];
let ids: string[] = [];

test.beforeAll(async ({ browser }) => {
  const admin = await browser.newContext({ storageState: ADMIN_STATE });
  for (const [username, displayName, role] of MEMBERS) {
    const created = await admin.request.post('/api/admin/members', { headers: CSRF, data: { username, displayName, role, securityLevel: 5, password: PASSWORD } });
    // A retried worker runs this again.
    if (created.status() !== 201) expect(await created.text()).toContain('"field":"username","code":"duplicate"');
  }
  const { items } = await (await admin.request.get('/api/admin/members')).json() as { items: { id: string; username: string }[] };
  await admin.close();
  const authorId = items.find((member) => member.username === REPORTER)!.id;
  ids = seedArticles(TITLES.map((title) => ({ title, body: `First words about ${title}.`, releaseDate: daysAgo(3), authorId, authorName: 'Drafts Reporter' })));
});
test.afterAll(() => deleteArticles(ids));

async function signIn(page: Page, username: string) {
  const response = await page.request.post('/api/member/login', { headers: CSRF, data: { username, password: PASSWORD } });
  expect(response.status(), await response.text()).toBe(200);
}
const text = (page: Page) => page.getByRole('textbox', { name: 'Text' });
const kept = (page: Page) => page.getByText('Draft saved. Only you can see it.');
const myDrafts = (page: Page) => page.getByRole('banner').getByRole('link', { name: /My drafts/ });
const discardButton = (page: Page) => page.getByRole('button', { name: 'Discard the draft' });
const save = async (page: Page) => {
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Changes saved.')).toBeVisible();
};

test('an Editor goes on with a change later, and readers keep the article until it is saved', async ({ page }) => {
  const [id] = ids;
  await signIn(page, EDITOR);
  await page.goto(`/?page=write&id=${id}`);
  await expect(discardButton(page)).toBeDisabled();
  await expect(myDrafts(page)).toHaveCount(0);
  await text(page).fill('Second thoughts about a comet.');
  await page.getByLabel('Title').fill('E2E drafts comet, again');
  await expect(kept(page)).toBeVisible();
  await expect(myDrafts(page)).toContainText('1');
  await expectGoodPage(page, 'the write page with a private draft');

  // Close saves what was typed last, without asking.
  await text(page).fill('Third thoughts about a comet.');
  await page.getByRole('button', { name: 'Close the editor' }).click();
  await expect(page).toHaveURL(new RegExp(`\\?article=${id}$`));
  await expect(page.getByRole('article')).toContainText('First words about E2E drafts comet.');

  await myDrafts(page).click();
  await expect(page.getByRole('heading', { level: 1, name: 'My drafts' })).toBeVisible();
  await expectGoodPage(page, 'My drafts');
  await page.getByRole('link', { name: 'Your articles that are not submitted yet' }).click();
  await expect(page).toHaveURL(/status=draft/);
  await page.goBack();
  await page.getByRole('link', { name: 'E2E drafts comet, again' }).click();
  await expect(page).toHaveURL(new RegExp(`\\?page=write&id=${id}$`));
  await expect(text(page)).toHaveValue('Third thoughts about a comet.');
  await save(page);
  await expect(myDrafts(page)).toHaveCount(0);
  await expect(discardButton(page)).toBeDisabled();
  await page.getByRole('button', { name: 'Close the editor' }).click();
  await expect(page.getByRole('article')).toContainText('Third thoughts about a comet.');
});

test('a draft is discarded, with what it had in Details', async ({ page }) => {
  await signIn(page, EDITOR);
  await page.goto(`/?page=write&id=${ids[1]}`);
  await page.getByRole('button', { name: 'Details' }).click();
  const details = page.getByRole('dialog', { name: 'Article details' });
  await details.getByLabel('Summary').fill('A moon that nobody knows.');
  await page.keyboard.press('Escape');
  await expect(kept(page)).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Details' }).click();
  await expect(details.getByLabel('Summary')).toHaveValue('A moon that nobody knows.');
  await page.keyboard.press('Escape');
  await discardButton(page).click();
  await page.getByRole('alertdialog', { name: 'Discard the draft' }).getByRole('button', { name: 'Discard the draft' }).click();
  await expect(myDrafts(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Details' }).click();
  await expect(details.getByLabel('Summary')).toHaveValue('');
});

test('a proposed edit that waits for the Editors changes only with Save', async ({ page }) => {
  await signIn(page, REPORTER);
  await page.goto(`/?page=write&id=${ids[2]}`);
  await expect(discardButton(page)).toHaveCount(0);
  await text(page).fill('The station has moved.');
  await page.getByRole('button', { name: 'Submit the edit' }).click();
  await expect(page).toHaveURL(/author=me$/);

  const proposal = async () => (await (await page.request.get(`/api/member/articles/${ids[2]}`)).json() as { revision: { content: { body: string } } }).revision.content.body;
  await page.goto(`/?page=write&id=${ids[2]}`);
  await text(page).fill('The station has moved twice.');
  await expect(kept(page)).toBeVisible();
  expect(await proposal()).toBe('The station has moved.');
  await save(page);
  expect(await proposal()).toBe('The station has moved twice.');
  await expect(myDrafts(page)).toHaveCount(0);
});

test('an article taken back to a draft saves itself again once its private draft is saved', async ({ page }) => {
  await signIn(page, REPORTER);
  await page.goto('/?page=write');
  await page.getByLabel('Title').fill('E2E drafts taken back');
  await text(page).fill('As it was submitted.');
  await page.getByRole('button', { name: 'Submit for review' }).click();
  await expect(page).toHaveURL(/author=me$/);
  await page.getByRole('link', { name: 'E2E drafts taken back', exact: true }).click();
  await text(page).fill('As it was changed since.');
  await expect(kept(page)).toBeVisible();

  const id = new URL(page.url()).searchParams.get('id')!;
  const article = async () => await (await page.request.get(`/api/member/articles/${id}`)).json() as { version: number; body: string };
  const before = await article();
  const withdrawn = await page.request.post(`/api/member/articles/${id}/withdraw`, { headers: CSRF, data: { version: before.version } });
  expect(withdrawn.status(), await withdrawn.text()).toBe(200);
  await page.reload();
  await expect(text(page)).toHaveValue('As it was changed since.');
  await page.getByRole('button', { name: 'Compare the versions' }).click();
  await page.getByRole('button', { name: 'Keep my version' }).click();
  await save(page);
  await expect(discardButton(page)).toHaveCount(0);
  await text(page).fill('As it was typed last.');
  await expect(page.getByRole('main').getByText('Draft saved.', { exact: true })).toBeVisible();
  expect((await article()).body).toBe('As it was typed last.');
  await expect(myDrafts(page)).toHaveCount(0);
  deleteArticles([id]);
});

test.describe('a change that somebody else made meanwhile', () => {
  // The server's refusal of the late save is an error in the console.
  test.use({ pageProblems: async ({ page: _page }, use) => use([]) });

  test('is compared before it is replaced', async ({ page, browser }) => {
    const id = ids[3];
    await signIn(page, EDITOR);
    await page.goto(`/?page=write&id=${id}`);
    await text(page).fill('The Editor saw a freighter.');
    await expect(kept(page)).toBeVisible();

    const context = await browser.newContext();
    const other = await context.newPage();
    await signIn(other, CHIEF);
    await other.goto(`/?page=write&id=${id}`);
    await text(other).fill('The Chief Editor saw two freighters.');
    await save(other);
    await context.close();

    await page.getByRole('button', { name: 'Save', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Compare the versions' });
    await expect(dialog.locator('del')).toContainText('The Chief Editor saw two freighters.');
    await expect(dialog.locator('ins')).toContainText('The Editor saw a freighter.');
    await expectGoodPage(page, 'the comparison');
    await page.keyboard.press('Escape');

    await page.reload();
    await expect(text(page)).toHaveValue('The Editor saw a freighter.');
    await page.getByRole('button', { name: 'Compare the versions' }).click();
    await dialog.getByRole('button', { name: 'Keep my version' }).click();
    await expect(page.getByText('This was changed after you started.')).toHaveCount(0);
    await save(page);
    await expect(myDrafts(page)).toHaveCount(0);
  });
});

test('the header with My drafts fits at 300 px with the 2× text size', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('agt_dispatch_settings', JSON.stringify({ fontScale: '2x', locale: 'en', timeZone: 'Auto' })));
  await signIn(page, CHIEF);
  await page.goto(`/?page=write&id=${ids[1]}`);
  await text(page).fill('The Chief Editor knows this moon.');
  await expect(myDrafts(page)).toBeVisible();
  await page.setViewportSize({ width: 300, height: 900 });
  expect(await hasHorizontalScroll(page), 'the header at 300px and 2×').toBe(false);
});
