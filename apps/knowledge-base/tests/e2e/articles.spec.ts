import { readFile } from 'node:fs/promises';
import type { Browser, Page } from '@playwright/test';
import { ADMIN_STATE, E2E_ADMIN, WIDTHS, expect, expectNoAxeViolations, hasHorizontalScroll, test } from './fixtures';

// The app from its first members on: an Editor writes articles, readers find them, and a Moderator looks after them.

const PASSWORD = 'member password 1234';
const EDITOR = { username: 'editor1', displayName: 'Editor One', role: 'Editor', level: '2' };
const MODERATOR = { username: 'moderator1', displayName: 'Moderator One', role: 'Moderator', level: '5' };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

/** The page as it is fits every width, and axe finds nothing on it. */
async function expectGoodPage(page: Page, label: string) {
  await expectNoAxeViolations(page, label);
  const size = page.viewportSize()!;
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: size.height });
    expect(await hasHorizontalScroll(page), `${label} at ${width} px`).toBe(false);
  }
  await page.setViewportSize(size);
}

async function signIn(page: Page, { username, displayName }: typeof EDITOR) {
  await page.goto('/?page=login');
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText(`Signed in as ${displayName}.`)).toBeVisible();
}

async function writeArticle(page: Page, title: string, level: string, text: string) {
  await page.goto('/?page=write');
  await page.getByLabel('Title').fill(title);
  await page.getByLabel('Security level').selectOption(level);
  await page.getByRole('textbox', { name: 'Text' }).fill(text);
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Article saved.')).toBeVisible();
}

/** Work in the dashboard, as the Admin. */
async function asAdmin(browser: Browser, work: (page: Page) => Promise<void>) {
  const context = await browser.newContext({ storageState: ADMIN_STATE });
  const page = await context.newPage();
  await page.goto('/admin');
  await work(page);
  await context.close();
}

/** Presses a button that saves a file. */
async function download(page: Page, name: string) {
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name }).click()]);
  return { name: file.suggestedFilename(), content: await readFile(await file.path()) };
}

/** The JPEG images in a PDF. */
function jpegsOf(pdf: Buffer): Buffer[] {
  const images: Buffer[] = [];
  for (let at = pdf.indexOf('/DCTDecode'); at !== -1; at = pdf.indexOf('/DCTDecode', at + 1)) {
    const start = pdf.indexOf('stream', at) + 'stream'.length;
    images.push(pdf.subarray(start + (pdf[start] === 13 ? 2 : 1), pdf.indexOf('endstream', start)));
  }
  return images;
}

const cards = (page: Page) => page.locator('.article-card h2');

test.describe.serial('articles', () => {
  test('the Admin creates an Editor and a Moderator in the dashboard', async ({ browser }) => {
    await asAdmin(browser, async (page) => {
      await expect(page.getByRole('tab')).toHaveText(['Data', 'Images', 'Members', 'Settings', /Server log/, 'Audit log', 'Backup & restore', 'Account']);
      await page.getByRole('tab', { name: 'Members' }).click();
      const form = page.getByRole('region', { name: 'Create a member' });
      for (const member of [EDITOR, MODERATOR]) {
        await form.getByLabel('Username').fill(member.username);
        await form.getByLabel('Display name').fill(member.displayName);
        await form.getByLabel('Role').selectOption(member.role);
        await form.getByLabel('Security level').selectOption(member.level);
        await form.getByLabel('Password').fill(PASSWORD);
        await form.getByRole('button', { name: 'Create a member' }).click();
        await expect(page.getByText(`Member ${member.username} created.`)).toBeVisible();
      }
      await expectNoAxeViolations(page, 'the Members tab');
    });
  });

  test('a visitor reads, and is asked to sign in before writing', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText('There are no articles yet.')).toBeVisible();
    await expect(page.getByText('Field-tested guides, community procedures, and traveller intelligence.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'New article' })).toHaveCount(0);
    await expectGoodPage(page, 'the empty list');
    await page.goto('/?page=write');
    await expect(page.getByRole('heading', { name: 'Members only' })).toBeVisible();
    await expectGoodPage(page, 'the closed write page');
    await page.goto('/?article=00000000-0000-4000-8000-000000000000');
    await expect(page.getByRole('heading', { name: 'Article not found' })).toBeFocused();
  });

  test('an Editor writes an article with an image, and changes it', async ({ page }) => {
    await signIn(page, EDITOR);
    await page.getByRole('link', { name: 'New article' }).click();

    // A new article starts at the usual level, and offers none above the writer's own.
    const level = page.getByLabel('Security level');
    await expect(level).toHaveValue('1');
    await expect(level.locator('option')).toHaveText([/^0 · /, /^1 · /, /^2 · /]);

    // What is missing is said at its field.
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Title is required.')).toBeVisible();
    await expectGoodPage(page, 'the write page');

    await page.getByLabel('Title').fill('Star map');
    await level.selectOption('0');
    const text = page.getByRole('textbox', { name: 'Text' });
    await text.fill('## Where\n\nNorth of the core.\n\n');
    await page.getByRole('button', { name: 'Insert image' }).click();
    await page.getByLabel('Image file').setInputFiles({ name: 'map.png', mimeType: 'image/png', buffer: PNG });
    await page.getByLabel('Image description').fill('A star map');
    await page.getByRole('dialog').getByRole('button', { name: 'Insert image' }).click();
    await expect(text).toHaveValue(/!\[A star map\]\(\/uploads\//);
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Article saved.')).toBeVisible();
    await expect(page).toHaveURL(/\?page=write&id=/);

    await page.getByRole('button', { name: 'Close' }).click();
    await expect(page.getByRole('heading', { name: 'Star map' })).toBeFocused();
    await expect(page.getByRole('img', { name: 'A star map' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'More actions' })).toHaveCount(0);
    await expectGoodPage(page, 'an article');

    await page.getByRole('link', { name: 'Edit the article' }).click();
    await page.getByLabel('Title').fill('Star map, corrected');
    await page.keyboard.press('Enter');
    await expect(page.getByText('Article saved.')).toBeVisible();

    // The image is on My images with its use.
    await page.getByRole('button', { name: /Account/ }).click();
    await page.getByRole('link', { name: 'My images' }).click();
    await expect(page.getByRole('link', { name: 'Star map, corrected' })).toBeVisible();
  });

  test('readers search and sort, and see only what their level allows', async ({ page, browser }) => {
    await signIn(page, EDITOR);
    await writeArticle(page, 'Bases', '0', 'Build a base with a teleporter, then draw a map of it.');
    await writeArticle(page, 'Quiet planets', '2', 'A map of the planets that nobody else has found.');

    await page.goto('/');
    await expect(cards(page)).toHaveText(['Quiet planets', 'Bases', 'Star map, corrected']);
    await expect(page.getByText('Articles: 3')).toBeVisible();
    await expectGoodPage(page, 'the list');

    const context = await browser.newContext();
    const visitor = await context.newPage();
    await visitor.goto('/');
    await expect(cards(visitor)).toHaveText(['Bases', 'Star map, corrected']);

    const order = visitor.getByLabel('Sort by');
    await expect(order.locator('option', { hasText: 'Best match first' })).toHaveCount(0);
    await visitor.getByRole('searchbox', { name: 'Search the articles' }).fill('map');
    await visitor.keyboard.press('Enter');
    await expect(visitor).toHaveURL('/?q=map');
    await expect(cards(visitor)).toHaveText(['Star map, corrected', 'Bases']);
    await expect(order).toHaveValue('relevance.desc');
    await order.selectOption('title.asc');
    await expect(cards(visitor)).toHaveText(['Bases', 'Star map, corrected']);
    await visitor.goBack();
    await expect(order).toHaveValue('relevance.desc');
    await visitor.getByRole('searchbox').fill('nothing like it');
    await visitor.keyboard.press('Enter');
    await expect(visitor.getByText('No article matches your search.')).toBeVisible();
    await context.close();
  });

  test('a Moderator looks after the tags, and writers choose them', async ({ page, browser }) => {
    await signIn(page, MODERATOR);
    await page.getByRole('button', { name: 'Manage tags' }).click();
    const dialog = page.getByRole('dialog', { name: 'Manage tags' });
    await dialog.getByRole('button', { name: 'Create tag' }).click();
    await expect(dialog.getByText('Name is required.')).toBeVisible();
    await dialog.getByLabel('Name').fill('Planets');
    await dialog.getByLabel('Color').fill('#000080');
    await dialog.getByRole('button', { name: 'Create tag' }).click();
    await expect(dialog.getByText('The tag was created.')).toBeVisible();
    await dialog.getByLabel('Name').fill('PLANETS');
    await page.keyboard.press('Enter');
    await expect(dialog.getByText('Name already exists.')).toBeVisible();
    await dialog.getByLabel('Name').fill('Short-lived');
    await page.keyboard.press('Enter');
    await expect(dialog.getByRole('listitem')).toHaveCount(2);
    await dialog.getByRole('button', { name: 'Edit Planets' }).click();
    await dialog.getByLabel('Name').fill('Worlds');
    await dialog.getByRole('button', { name: 'Save tag' }).click();
    await expect(dialog.getByText('The tag was saved.')).toBeVisible();
    await expectGoodPage(page, 'the tags');
    await page.keyboard.press('Escape');

    // The picker, with the keyboard alone. A name that no tag has becomes one.
    await page.goto('/');
    await page.getByRole('link', { name: 'Bases' }).click();
    await page.getByRole('link', { name: 'Edit the article' }).click();
    const picker = page.getByRole('combobox', { name: 'Tags' });
    await picker.fill('wor');
    await page.keyboard.press('Enter');
    await expect(page.getByText('Tags selected: 0 of 12.')).toBeVisible();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('option', { name: 'Worlds' })).toHaveAttribute('aria-selected', 'true');
    await expectNoAxeViolations(page, 'the open tag picker');
    await picker.fill('Teleporters');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(page.getByText('Tags selected: 2 of 12.')).toBeVisible();
    await picker.fill('short');
    await page.getByRole('option', { name: 'Short-lived' }).click();
    await picker.press('Escape');
    await expect(page.locator('.tag-option')).toHaveCount(0);
    await page.getByRole('button', { name: 'Remove Worlds' }).click();
    await expectGoodPage(page, 'the write page with tags');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Article saved.')).toBeVisible();

    // A deleted tag leaves the article, also the one being written, which has nothing to save for it.
    await page.getByRole('button', { name: 'Manage tags' }).click();
    await dialog.getByRole('button', { name: 'Delete Short-lived' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete Short-lived' }).click();
    await expect(dialog.getByText('The tag was deleted.')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByText('Tags selected: 1 of 12.')).toBeVisible();
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(page.locator('.title-bar .chip')).toHaveText(['Public', 'Teleporters']);
    await expect(page.locator('.title-bar .chip').first()).toHaveCSS('color', 'rgb(42, 255, 0)');
    await expectGoodPage(page, 'an article with tags');

    // An Editor chooses from the list, and cannot add to it.
    const context = await browser.newContext();
    const editor = await context.newPage();
    await signIn(editor, EDITOR);
    await expect(editor.getByRole('button', { name: 'Manage tags' })).toHaveCount(0);
    await editor.getByRole('link', { name: 'New article' }).click();
    await editor.getByRole('combobox', { name: 'Tags' }).fill('Mine');
    await expect(editor.getByText('No matching tags.')).toBeVisible();
    await expect(editor.locator('.tag-option')).toHaveCount(0);
    await context.close();
  });

  test('readers filter the list, and see it as cards or as rows', async ({ page }) => {
    await signIn(page, EDITOR);
    await page.goto('/');
    await expect(cards(page)).toHaveCount(3);
    await page.getByRole('button', { name: 'Filters' }).click();
    const dialog = page.getByRole('dialog', { name: 'Filter articles' });
    await expect(dialog.getByLabel('Security level').locator('option')).toHaveCount(4);
    await dialog.getByLabel('Tag').selectOption({ label: 'Teleporters' });
    await dialog.getByLabel('Pinned').selectOption({ label: 'No' });
    await expectGoodPage(page, 'the filters');
    await dialog.getByRole('button', { name: 'Done' }).click();
    await expect(cards(page)).toHaveText(['Bases']);
    await expect(page).toHaveURL(/\?tag=[0-9a-f-]+&pinned=false$/);
    await expect(page.getByRole('button', { name: 'Filters (2 active)' })).toBeVisible();
    await expectGoodPage(page, 'the filtered list');
    // The filters are in the address, so they survive a reload.
    await page.reload();
    await expect(cards(page)).toHaveText(['Bases']);
    await page.getByRole('button', { name: 'Remove filter Tag: Teleporters' }).click();
    await expect(cards(page)).toHaveCount(3);

    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByLabel('Article list').selectOption('rows');
    await page.keyboard.press('Escape');
    await expect(page.locator('.article-list.is-rows')).toBeVisible();
    await expectGoodPage(page, 'the list as rows');
    await page.reload();
    await expect(page.locator('.article-list.is-rows')).toBeVisible();
  });

  test('members compare the versions of an article, and a Moderator restores one', async ({ page, browser }) => {
    await signIn(page, EDITOR);
    await page.goto('/');
    await page.getByRole('link', { name: 'Bases' }).click();
    await page.getByRole('link', { name: 'Edit the article' }).click();
    await page.getByRole('textbox', { name: 'Text' }).fill('Build a base with two teleporters.\n\nThen draw a map of it.');
    await page.getByLabel('Title').fill('Big bases');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Article saved.')).toBeVisible();
    await page.getByRole('button', { name: 'Close' }).click();
    await page.getByRole('link', { name: 'History' }).click();
    await expect(page.getByRole('heading', { name: 'History: Big bases' })).toBeFocused();

    // It opens with the last change.
    await expect(page.getByRole('heading', { name: 'Compare version 2 with version 3' })).toBeVisible();
    await expect(page.getByRole('row', { name: 'Title Bases Big bases' })).toBeVisible();
    const diff = page.locator('.diff-lines');
    await expect(diff.locator('del')).toContainText('Build a base with a teleporter');
    await expect(diff.locator('ins').first()).toContainText('two teleporters');
    await expect(page.getByRole('button', { name: /Restore/ })).toHaveCount(0);
    await expectGoodPage(page, 'the history');

    await page.getByRole('button', { name: /^Version 2/ }).click();
    await expect(page.getByRole('row', { name: 'Tags None Teleporters' })).toBeVisible();
    await expect(diff).toHaveCount(0);
    await page.getByLabel('Later version').selectOption('1');
    await expect(page.getByText('There is no difference between them.')).toBeVisible();
    const address = page.url();

    const context = await browser.newContext();
    const visitor = await context.newPage();
    await visitor.goto(address);
    await expect(visitor.getByText('Sign in to see the versions of an article.')).toBeVisible();
    await signIn(visitor, MODERATOR);
    await visitor.goto(address);
    const restore = visitor.getByRole('button', { name: 'Restore version 2' });
    await restore.click();
    await expect(visitor.getByRole('alertdialog')).toContainText('its security level “Public”');
    await visitor.getByRole('alertdialog').getByRole('button', { name: 'Restore version 2' }).click();
    await expect(visitor.getByText('Version 2 restored.')).toBeVisible();
    await expect(visitor.getByRole('heading', { name: 'Bases', exact: true })).toBeVisible();
    await visitor.getByRole('link', { name: 'History' }).click();
    await expect(visitor.getByRole('button', { name: /^Version 4/ })).toBeVisible();
    await expectGoodPage(visitor, 'the history, for a Moderator');
    await context.close();
  });

  test('an article has a thumbnail in the list, and members share and download it', async ({ page, context, browser }) => {
    await signIn(page, EDITOR);
    await page.goto('/');
    await page.getByRole('link', { name: 'Star map, corrected' }).click();
    await page.getByRole('link', { name: 'Edit the article' }).click();
    const open = page.getByRole('button', { name: 'Thumbnail' });
    await open.click();
    const dialog = page.getByRole('dialog', { name: 'Thumbnail' });
    await dialog.getByRole('button', { name: 'A star map' }).click();
    await expect(dialog.getByText('Thumbnail set.')).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'A star map' })).toHaveAttribute('aria-pressed', 'true');
    await expectGoodPage(page, 'the Thumbnail dialog');
    // Any other image is cut to size before it is uploaded.
    await dialog.locator('input[type=file]').setInputFiles({ name: 'notes.png', mimeType: 'image/png', buffer: Buffer.from('no image') });
    await expect(dialog.getByRole('alert')).toContainText('cannot read this image');
    await dialog.locator('input[type=file]').setInputFiles({ name: 'other.png', mimeType: 'image/png', buffer: PNG });
    const preview = dialog.getByRole('img', { name: 'Thumbnail' });
    await expect(preview).toHaveAttribute('src', /\.webp$/);
    await expect.poll(() => preview.evaluate((image: HTMLImageElement) => [image.naturalWidth, image.naturalHeight])).toEqual([640, 360]);
    await page.keyboard.press('Escape');
    await expect(open).toBeFocused();
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Article saved.')).toBeVisible();
    await page.getByRole('button', { name: 'Close' }).click();

    const visitors = await browser.newContext();
    const visitor = await visitors.newPage();
    await visitor.goto('/');
    await expect(visitor.locator('.article-card', { hasText: 'Star map, corrected' }).locator('img')).toHaveAttribute('src', /\.webp$/);
    await expectGoodPage(visitor, 'the list with a thumbnail');
    await visitors.close();

    // The link, and other sites for an article that everyone may read.
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const share = page.getByRole('region', { name: 'Share' });
    await expect(share.getByRole('link')).toHaveText([/^X/, /^Reddit/, /^Facebook/, /^Bluesky/]);
    await share.getByRole('button', { name: 'Copy link' }).click();
    await expect(page.getByText('Link copied.')).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(page.url());

    // Downloads are for members who turn them on.
    await expect(page.getByRole('button', { name: /^Download/ })).toHaveCount(0);
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByLabel('Article downloads').selectOption('on');
    await page.keyboard.press('Escape');
    const markdown = await download(page, 'Download as Markdown');
    expect(markdown.name).toBe('star-map-corrected.md');
    expect(markdown.content.toString()).toContain(`![A star map](${new URL('/uploads/', page.url()).href}`);
    await expectGoodPage(page, 'an article with its downloads');
  });

  test('members say whether an article helped, and Moderators see how many', async ({ page, browser }) => {
    await signIn(page, EDITOR);
    await page.goto('/');
    await page.getByRole('link', { name: 'Star map, corrected' }).click();
    const question = page.getByRole('region', { name: 'Was this helpful?' });
    const [yes, no] = ['Yes', 'No'].map((name) => question.getByRole('button', { name, exact: true }));
    await yes.click();
    await expect(page.getByText('Thanks for your answer.')).toBeVisible();
    await expect(yes).toHaveAttribute('aria-pressed', 'true');
    await expect(yes).toBeFocused();
    await no.click();
    await expect(no).toHaveAttribute('aria-pressed', 'true');
    await expect(yes).toHaveAttribute('aria-pressed', 'false');
    await expectGoodPage(page, 'an answered article');
    await page.reload();
    await expect(no).toHaveAttribute('aria-pressed', 'true');
    await no.click();
    await expect(page.getByText('Your answer was taken back.')).toBeVisible();
    await expect(no).toHaveAttribute('aria-pressed', 'false');
    await yes.click();
    await expect(yes).toHaveAttribute('aria-pressed', 'true');
    const address = page.url();

    // Only Moderators see the counts.
    await expect(page.getByRole('link', { name: 'Feedback' })).toHaveCount(0);
    await page.goto('/?page=feedback');
    await expect(page.getByRole('alert')).toBeVisible();

    const context = await browser.newContext();
    const visitor = await context.newPage();
    await visitor.goto(address);
    await expect(visitor.getByRole('heading', { name: 'Star map, corrected' })).toBeVisible();
    await expect(visitor.getByRole('region', { name: 'Was this helpful?' })).toHaveCount(0);
    await visitor.goto('/?page=feedback');
    await expect(visitor.getByText('Sign in to see how members answered.')).toBeVisible();
    await signIn(visitor, MODERATOR);
    await visitor.getByRole('link', { name: 'Feedback' }).click();
    await expect(visitor.getByRole('heading', { name: 'Feedback' })).toBeFocused();
    await expect(visitor.getByRole('row')).toHaveText(['ArticleYesNo', 'Star map, corrected10']);
    await expect(visitor.getByText('Editor One')).toHaveCount(0);
    await expectGoodPage(visitor, 'the Feedback page');
    await visitor.getByRole('link', { name: 'Star map, corrected' }).click();
    await expect(visitor).toHaveURL(address);
    await context.close();
  });

  test('the Admin sees how much there is, and finds any article', async ({ browser }) => {
    await asAdmin(browser, async (page) => {
      const statistics = page.getByRole('region', { name: 'Statistics' });
      await expect(statistics.locator('.admin-stats div', { hasText: 'Articles' })).toHaveText('3Articles');
      await expect(statistics.locator('.admin-stats div', { hasText: '2 · ' })).toHaveText(/^12 · /);
      const inventory = page.locator('section', { has: page.getByRole('heading', { name: 'Article inventory' }) });
      await expect(inventory.getByText('Articles: 3')).toBeVisible();
      await expectGoodPage(page, 'the Data tab');
      await inventory.getByLabel('Security level').selectOption('2');
      await inventory.getByRole('button', { name: 'Apply filters' }).click();
      await expect(inventory.getByText('Articles: 1')).toBeVisible();
      await expect(inventory.getByRole('row')).toHaveText([/^Title/, /^Quiet planets.*Editor One$/]);
      await inventory.getByRole('button', { name: 'Reset' }).click();
      await inventory.getByLabel('Search the articles').fill('teleporter');
      await page.keyboard.press('Enter');
      await expect(inventory.getByRole('row')).toHaveText([/^Title/, /^Bases/]);
    });
  });

  test('a Moderator pins, protects, verifies and deletes', async ({ page, browser }) => {
    await signIn(page, MODERATOR);
    await page.goto('/');
    await page.getByRole('link', { name: 'Star map, corrected' }).click();
    const more = page.getByRole('button', { name: 'More actions' });
    for (const [action, done, chip] of [
      ['Pin the article', 'Article pinned.', 'Pinned'], ['Protect the article', 'Article protected: only Moderators can edit it.', 'Protected'],
      ['Mark as verified', 'Article marked as verified.', 'Verified'],
    ]) {
      await more.click();
      await page.getByRole('menuitem', { name: action }).click();
      await expect(page.getByText(done)).toBeVisible();
      await expect(page.locator('.chip', { hasText: chip })).toBeVisible();
    }
    await expectGoodPage(page, 'a pinned article');

    // An Editor sees it first in the list, and reads its text without changing it.
    const context = await browser.newContext();
    const editor = await context.newPage();
    await signIn(editor, EDITOR);
    await editor.goto('/');
    await expect(cards(editor).first()).toHaveText('Star map, corrected');
    await cards(editor).first().getByRole('link').click();
    await expect(editor.getByRole('img', { name: 'A star map' })).toBeVisible();
    await expect(editor.getByRole('link', { name: 'Edit the article' })).toHaveCount(0);
    await editor.goto(`/?page=write&id=${new URL(editor.url()).searchParams.get('article')}`);
    await expect(editor.getByText('This article is protected. Only Moderators can edit it.')).toBeVisible();
    await expect(editor.getByLabel('Title')).toBeDisabled();
    await context.close();

    await more.click();
    await page.getByRole('menuitem', { name: 'Delete the article' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete the article' }).click();
    await expect(page.getByText('Article deleted.')).toBeVisible();
    await expect(cards(page)).toHaveText(['Bases', 'Quiet planets']);
  });

  test('visitors are asked to sign in while the Admin keeps the articles to members', async ({ page, browser }) => {
    const browsing = (allowed: boolean) => asAdmin(browser, async (admin) => {
      const answer = await admin.request.put('/api/admin/settings', { headers: { 'x-agt-request': '1' }, data: { values: { 'access.allowPublicBrowsing': allowed } } });
      expect(answer.status()).toBe(200);
    });
    await browsing(false);
    try {
      await page.goto('/');
      await expect(page.getByText('Sign in to read the Knowledge Base.')).toBeVisible();
      await expectGoodPage(page, 'the closed list');
      await page.locator('main').getByRole('link', { name: 'Sign in' }).click();
      await expect(page).toHaveURL('/?page=login');
    } finally {
      await browsing(true);
    }
  });

  test('a PDF of an article has the usual text size, and no page ends within a line', async ({ page, pageProblems }) => {
    await signIn(page, EDITOR);
    const sentence = 'Travellers record the glyphs of every portal they pass, with the planet, the system and the galaxy beside them. ';
    const everything = `## Part\n\n> A quote with \`code\`.\n\n| Item | Count |\n| --- | --- |\n| Carbon | 50 |\n\n[Join](https://example.org "button:primary")\n\n\`\`\`\ncode\n\`\`\`\n\n![AGT](${new URL('/AgtOfficialLogo.webp', page.url()).href})`;
    await writeArticle(page, 'Long journeys', '2', [everything, ...Array.from({ length: 14 }, (_, n) => `Paragraph ${n + 1}. ${sentence.repeat(9 + (n % 5))}`)].join('\n\n'));
    await page.getByRole('button', { name: 'Close' }).click();
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByLabel('Article downloads').selectOption('on');
    await page.keyboard.press('Escape');
    const usual = await download(page, 'Download as PDF');
    expect(usual.name).toBe('long-journeys.pdf');
    expect(usual.content.subarray(0, 5).toString()).toBe('%PDF-');
    await expect(page.getByText('Creating PDF…')).toHaveCount(0);
    await expect(page.locator('.article-pdf')).toHaveCount(0);

    // Each page is one JPEG. Only a line that is cut leaves dark pixels in its first or last rows.
    const pages = jpegsOf(usual.content);
    expect(pages.length).toBeGreaterThan(2);
    const cut = await page.evaluate(async (images) => Promise.all(images.map(async (image) => {
      const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(image), (char) => char.charCodeAt(0))], { type: 'image/jpeg' }));
      const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!;
      context.drawImage(bitmap, 0, 0);
      const dark = (y: number) => {
        const { data } = context.getImageData(0, y, bitmap.width, 3);
        return data.some((_, i) => i % 4 === 0 && data[i] < 160 && data[i + 1] < 160 && data[i + 2] < 160);
      };
      return { top: dark(0), bottom: dark(bitmap.height - 3) };
    })), pages.map((image) => image.toString('base64')));
    expect(cut.slice(1).some(({ top }) => top)).toBe(false);
    expect(cut.slice(0, -1).some(({ bottom }) => bottom)).toBe(false);

    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('dialog').getByLabel('Font scale').selectOption('2x');
    await page.keyboard.press('Escape');
    expect(jpegsOf((await download(page, 'Download as PDF')).content)).toHaveLength(pages.length);

    // The library tries out what the browser can do with images and a style that the page's policy blocks. It does not need them.
    const blocked = /^console: (CSP violation: (img-src data|style-src-attr inline)$|Loading the image 'data:image\/|Applying inline style )/;
    pageProblems.splice(0, Infinity, ...pageProblems.filter((problem) => !blocked.test(problem)));
  });

  test('a traveller signs in with their AGT account', async ({ page }) => {
    await page.goto('/?page=login');
    await page.getByRole('radio', { name: 'AGT account' }).check();
    await page.getByLabel('Traveller Name').fill('Vega Editor');
    await page.getByLabel('Password', { exact: true }).fill('Vega "Star", +1\\');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByText('Signed in as Vega Editor.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'New article' })).toBeVisible();
  });
});

test('the Admin signs in to the dashboard', async ({ page }) => {
  await page.goto('/admin');
  await page.getByLabel('Username').fill(E2E_ADMIN.username);
  await page.getByLabel('Password').fill(E2E_ADMIN.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('tab', { name: 'Data', selected: true })).toBeVisible();
});
