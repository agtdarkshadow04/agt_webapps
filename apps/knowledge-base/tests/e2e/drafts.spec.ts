import type { Page } from '@playwright/test';
import { ADMIN_STATE, MEMBER_PASSWORD, expect, expectGoodPage, signIn, test } from './fixtures';

const EDITOR = { username: 'writer2', displayName: 'Writer Two', role: 'Editor', securityLevel: 2 };
const MODERATOR = { username: 'moderator2', displayName: 'Moderator Two', role: 'Moderator', securityLevel: 5 };

test.beforeAll(async ({ browser }) => {
  const admin = await browser.newContext({ storageState: ADMIN_STATE });
  for (const member of [EDITOR, MODERATOR]) {
    const created = await admin.request.post('/api/admin/members', { headers: { 'x-agt-request': '1' }, data: { ...member, password: MEMBER_PASSWORD } });
    expect(created.status(), await created.text()).toBe(201);
  }
  await admin.close();
});

const text = (page: Page) => page.getByRole('textbox', { name: 'Text' });
const title = (page: Page) => page.getByLabel('Title');
const kept = (page: Page) => page.getByText('Draft saved. Only you can see it.');
const myDrafts = (page: Page) => page.getByRole('banner').getByRole('link', { name: /My drafts/ });
const save = async (page: Page) => {
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Article saved.')).toBeVisible();
};

test('a new article is kept while it is written, for its writer alone', async ({ page, browser }) => {
  await signIn(page, EDITOR);
  await expect(myDrafts(page)).toHaveCount(0);
  await page.goto('/?page=write');
  await title(page).fill('Glyph hunting');
  await text(page).fill('Look for a portal first, then');
  await expect(kept(page)).toBeVisible();
  await expect(page).toHaveURL(/\?page=write&draft=/);
  await expect(myDrafts(page)).toContainText('1');
  await expectGoodPage(page, 'the editor with a draft');

  // A link saves what was typed last, without asking.
  await text(page).fill('Look for a portal first, then charge its glyphs.');
  await myDrafts(page).click();
  await expect(page.getByRole('heading', { name: 'My drafts' })).toBeVisible();
  await expect(page.getByRole('article').or(page.getByRole('listitem')).filter({ hasText: 'Glyph hunting' }).first()).toContainText('New');
  await expectGoodPage(page, 'My drafts');
  await page.getByRole('link', { name: 'Glyph hunting' }).click();
  await expect(text(page)).toHaveValue('Look for a portal first, then charge its glyphs.');

  const other = await (await browser.newContext()).newPage();
  await signIn(other, MODERATOR);
  await expect(other.getByRole('link', { name: 'Glyph hunting' })).toHaveCount(0);
  await expect(myDrafts(other)).toHaveCount(0);
  await other.context().close();

  await save(page);
  await expect(page).toHaveURL(/\?page=write&id=/);
  await expect(myDrafts(page)).toHaveCount(0);
  await expect(kept(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByText('charge its glyphs.')).toBeVisible();
});

test('readers keep the article until the change is saved, and a discarded draft leaves it as it was', async ({ page }) => {
  await signIn(page, EDITOR);
  await page.getByRole('link', { name: 'Glyph hunting' }).click();
  const article = page.url();
  await page.getByRole('link', { name: 'Edit the article' }).click();
  await text(page).fill('Something that nobody should read yet.');
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByText('charge its glyphs.')).toBeVisible();

  await page.getByRole('link', { name: 'Edit the article' }).click();
  await expect(text(page)).toHaveValue('Something that nobody should read yet.');
  await page.getByRole('button', { name: 'Discard the draft' }).click();
  await page.getByRole('alertdialog', { name: 'Discard the draft' }).getByRole('button', { name: 'Discard the draft' }).click();
  await expect(text(page)).toHaveValue(/charge its glyphs\.$/);
  await expect(page.getByRole('button', { name: 'Discard the draft' })).toBeDisabled();
  await expect(myDrafts(page)).toHaveCount(0);

  // A change that the writer takes back leaves no draft.
  const before = await text(page).inputValue();
  await text(page).fill(`${before} More.`);
  await expect(kept(page)).toBeVisible();
  await text(page).fill(before);
  await expect(myDrafts(page)).toHaveCount(0);
  await page.goto(article);
  await expect(page.getByText('charge its glyphs.')).toBeVisible();
});

test.describe('a change that somebody else made meanwhile', () => {
  // The server's refusal of the late save is an error in the console.
  test.use({ pageProblems: async ({ page: _page }, use) => use([]) });

  test('is compared before it is replaced', async ({ page, browser }) => {
    await signIn(page, EDITOR);
    await page.getByRole('link', { name: 'Glyph hunting' }).click();
    await page.getByRole('link', { name: 'Edit the article' }).click();
    await text(page).fill('The editor says to charge every glyph.');
    await expect(kept(page)).toBeVisible();

    const context = await browser.newContext();
    const other = await context.newPage();
    await signIn(other, MODERATOR);
    await other.getByRole('link', { name: 'Glyph hunting' }).click();
    await other.getByRole('link', { name: 'Edit the article' }).click();
    await text(other).fill('The moderator says to find an exosuit first.');
    await save(other);
    await context.close();

    await page.getByRole('button', { name: 'Save' }).click();
    const dialog = page.getByRole('dialog', { name: 'Compare the versions' });
    await expect(dialog).toContainText('The moderator says to find an exosuit first.');
    await expect(dialog).toContainText('The editor says to charge every glyph.');
    await expectGoodPage(page, 'the comparison');
    await page.keyboard.press('Escape');

    // The draft, opened again, still knows that it is behind.
    await page.reload();
    await expect(text(page)).toHaveValue('The editor says to charge every glyph.');
    await expect(page.getByText('This was changed after you started.')).toBeVisible();
    await expectGoodPage(page, 'the editor of an outdated draft');
    await page.getByRole('button', { name: 'Compare the versions' }).click();
    await dialog.getByRole('button', { name: 'Keep my version' }).click();
    await expect(page.getByText('This was changed after you started.')).toHaveCount(0);
    await save(page);
    await expect(myDrafts(page)).toHaveCount(0);
  });

  test('of the draft itself, in another window, is not overwritten', async ({ page }) => {
    await signIn(page, EDITOR);
    await page.goto('/?page=write');
    await title(page).fill('Two windows');
    await expect(kept(page)).toBeVisible();
    const second = await page.context().newPage();
    await second.goto(page.url());
    await text(second).fill('From the second window.');
    await expect(kept(second)).toBeVisible();
    await second.close();

    await text(page).fill('From the first window.');
    await expect(page.getByText('This draft was changed in another window.')).toBeVisible();
    await myDrafts(page).click();
    await page.getByRole('alertdialog', { name: 'Leave without saving?' }).getByRole('button', { name: 'Leave' }).click();
    await page.getByRole('link', { name: 'Two windows' }).click();
    await expect(text(page)).toHaveValue('From the second window.');

    await myDrafts(page).click();
    await page.getByRole('button', { name: 'Discard the draft' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Discard the draft' }).click();
    await expect(page.getByText('You have no drafts.')).toBeVisible();
  });
});
