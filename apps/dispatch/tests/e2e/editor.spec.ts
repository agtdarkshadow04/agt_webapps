import type { APIRequestContext, Browser, Page } from '@playwright/test';
import { ADMIN_STATE, WIDTHS, expect, expectNoAxeViolations, hasHorizontalScroll, test } from './fixtures';

// The suite's Markdown editor (libraries/markdown-editor) on the write page: its action bar and More menu, the contents
// pane and the preview beside the text, undo, the phone layout, leaving with unsaved changes, and Details, which holds
// everything about the article but its title, category and text. Checked with axe (WCAG 2.2 AA) and at every UI-12
// width (TEST-6).

const CSRF = { 'x-agt-request': '1' };
const PASSWORD = 'editor e2e password 1';
const RUN = Date.now().toString(36);

async function expectNoScroll(page: Page, label: string) {
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    expect(await hasHorizontalScroll(page), `${label} at ${width}px`).toBe(false);
  }
  await page.setViewportSize({ width: 1280, height: 900 });
}

async function createMember(browser: Browser, username: string) {
  const context = await browser.newContext({ storageState: ADMIN_STATE });
  const response = await context.request.post('/api/admin/members', {
    headers: CSRF, data: { username, displayName: `Editor Test ${RUN}`, role: 'Reporter', securityLevel: 5, password: PASSWORD },
  });
  expect(response.status(), await response.text()).toBe(201);
  await context.close();
}

async function signInAs(request: APIRequestContext, username: string) {
  await request.post('/api/member/logout', { headers: CSRF });
  const response = await request.post('/api/member/login', { headers: CSRF, data: { username, password: PASSWORD } });
  expect(response.status(), await response.text()).toBe(200);
}

const reporter = `editor.reporter.${RUN}`;

test.beforeAll(async ({ browser }) => {
  await createMember(browser, reporter);
});

const text = (page: Page) => page.getByRole('textbox', { name: 'Text' });
const preview = (page: Page) => page.getByRole('region', { name: 'Preview' });
const contents = (page: Page) => page.getByRole('navigation', { name: 'Contents' });
const tool = (page: Page, name: string) => page.locator('.action-bar').getByRole('button', { name, exact: true });
async function more(page: Page, name: string) {
  await tool(page, 'More').click();
  await page.getByRole('menuitem', { name, exact: true }).click();
}
/** Selects the first `words` in the text, as dragging over them would. */
const select = (page: Page, words: string) => text(page).evaluate((element: HTMLTextAreaElement, wanted) => {
  element.focus();
  const start = element.value.indexOf(wanted);
  element.setSelectionRange(start, start + wanted.length);
}, words);
const selected = (page: Page) => text(page).evaluate((element: HTMLTextAreaElement) => element.value.slice(element.selectionStart, element.selectionEnd));

const LONG = ['## Departure', '', ...Array.from({ length: 40 }, (_, line) => `Paragraph ${line} on the way.\n`), '### Fuel', '', 'Enough of it.', '',
  ...Array.from({ length: 40 }, (_, line) => `Mile ${line}.\n`), '## Arrival', '', 'A calm planet.', '', ...Array.from({ length: 40 }, (_, line) => `Day ${line}.\n`)].join('\n');

async function openWritePage(page: Page, title: string) {
  await signInAs(page.request, reporter);
  await page.goto('/?page=write');
  await page.getByLabel('Title').fill(`${title} ${RUN}`);
}

test('the action bar: every button named by its tooltip, the More menu, and the page\'s own buttons above it', async ({ page }) => {
  await openWritePage(page, 'E2E bar');
  const bar = page.locator('.action-bar');
  await text(page).fill('## One');
  for (const name of ['Contents', 'Undo', 'Redo', 'Heading 2', 'Heading 3', 'Bold', 'Italic', 'Link', 'Bulleted list', 'Insert image', 'More', 'Preview', 'Close the editor', 'Save']) {
    const control = tool(page, name);
    await control.hover();
    await expect(control.locator('.tooltip')).toHaveText(name);
    // The icon sits in the middle of its button (#60).
    const gaps = await control.evaluate((element) => {
      const outer = element.getBoundingClientRect();
      const icon = element.querySelector('svg')!.getBoundingClientRect();
      return [icon.left - outer.left - (outer.right - icon.right), icon.top - outer.top - (outer.bottom - icon.bottom)];
    });
    for (const gap of gaps) expect(Math.abs(gap), `${name} is centred`).toBeLessThan(1);
  }
  // Submitting and the article's details are the page's, not the editor's.
  await expect(bar.getByRole('button', { name: /Submit|Details/ })).toHaveCount(0);
  await expect(page.locator('.title-bar').getByRole('button', { name: 'Submit for review' })).toBeVisible();

  await tool(page, 'More').click();
  await expect(page.getByRole('menuitem')).toHaveText(['Numbered list', 'Check list', 'Quote', 'Code', 'Table', 'Insert button', 'Markdown guide']);
  await expectNoAxeViolations(page, 'the editor with its menu open');
  await page.keyboard.press('Escape');
  await expect(tool(page, 'More')).toBeFocused();
  // The guide opens in a new tab. The address is only recorded: no test reaches another site.
  await page.evaluate(() => { window.open = (...args) => { document.documentElement.dataset.opened = args.join(' '); return null; }; });
  await more(page, 'Markdown guide');
  await expect(page.locator('html')).toHaveAttribute('data-opened', 'https://www.markdownguide.org/basic-syntax/ _blank noopener,noreferrer');

  // Pinned, the bar stays below the header, here as on every page.
  await page.getByRole('button', { name: 'Pin the toolbar' }).click();
  await expect(page.getByRole('button', { name: 'Pin the toolbar' })).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Pin the toolbar' })).toHaveAttribute('aria-pressed', 'true');
  await expectNoAxeViolations(page, 'the editor');
  await expectNoScroll(page, 'the editor');
});

test('formatting changes the selection, keeps it, and one Undo takes each change back', async ({ page }) => {
  await openWritePage(page, 'E2E formatting');
  const start = 'Our route\nleads to Calypso.\nBring fuel\nand food.';
  await text(page).click();
  await page.keyboard.insertText(start);

  await select(page, 'Calypso');
  await tool(page, 'Bold').click();
  await expect(text(page)).toHaveValue(start.replace('Calypso', '**Calypso**'));
  await expect(text(page)).toBeFocused();
  expect(await selected(page)).toBe('Calypso');
  await tool(page, 'Italic').click();
  await expect(text(page)).toHaveValue(start.replace('Calypso', '***Calypso***'));
  await tool(page, 'Undo').click();
  await expect(text(page)).toHaveValue(start.replace('Calypso', '**Calypso**'));
  await tool(page, 'Undo').click();
  await expect(text(page)).toHaveValue(start);
  await tool(page, 'Redo').click();
  await expect(text(page)).toHaveValue(start.replace('Calypso', '**Calypso**'));
  await page.keyboard.press('Control+z');
  await expect(text(page)).toHaveValue(start);

  await select(page, 'Our route');
  await tool(page, 'Heading 2').click();
  await expect(preview(page).getByRole('heading', { level: 2, name: 'Our route' })).toBeVisible();
  await tool(page, 'Heading 3').click();
  await expect(preview(page).getByRole('heading', { level: 3, name: 'Our route' })).toBeVisible();

  await select(page, 'Bring fuel\nand food.');
  await tool(page, 'Bulleted list').click();
  await expect(text(page)).toHaveValue(/\n- Bring fuel\n- and food\.$/);
  // The menu takes focus, but the text keeps its selection.
  await more(page, 'Check list');
  await expect(text(page)).toHaveValue(/\n- \[ \] Bring fuel\n- \[ \] and food\.$/);
  await expect(preview(page).getByRole('checkbox')).toHaveCount(2);
  await more(page, 'Numbered list');
  await expect(text(page)).toHaveValue(/\n1\. Bring fuel\n2\. and food\.$/);

  await select(page, 'leads');
  await tool(page, 'Link').click();
  expect(await selected(page)).toBe('https://');
  await page.keyboard.type('https://example.org');
  await expect(preview(page).getByRole('link', { name: 'leads' })).toHaveAttribute('href', 'https://example.org/');
  await more(page, 'Table');
  expect(await selected(page)).toBe('Column');
  await page.keyboard.type('Planet');
  await expect(preview(page).getByRole('columnheader', { name: 'Planet' })).toBeVisible();
  await expectNoAxeViolations(page, 'the editor with every kind of formatting');

  await tool(page, 'Save').click();
  await expect(page.getByRole('status').filter({ hasText: 'Draft saved.' })).toBeVisible();
});

test('the contents pane leads to each heading in the text and in the preview, and marks the one with the caret', async ({ page }) => {
  await openWritePage(page, 'E2E contents');
  await expect(tool(page, 'Contents')).toBeDisabled();
  await text(page).fill(LONG);
  await expect(contents(page).getByRole('link')).toHaveText(['Departure', 'Fuel', 'Arrival']);
  await contents(page).getByRole('link', { name: 'Fuel' }).click();
  await expect(contents(page).getByRole('link', { name: 'Fuel' })).toHaveAttribute('aria-current', /.+/);
  await expect(text(page)).toBeFocused();
  await expect(preview(page).getByRole('heading', { name: 'Fuel' })).toBeInViewport();
  // The caret is on the heading, and the pane scrolled to it.
  await page.keyboard.type('>');
  await expect(text(page)).toHaveValue(/\n>### Fuel\n/);
  await page.keyboard.press('Backspace');
  const place = await text(page).evaluate((element: HTMLTextAreaElement) => element.scrollTop / element.scrollHeight);
  expect(place).toBeGreaterThan(0.2);
  expect(place).toBeLessThan(0.5);

  // A window that was as narrow as a phone for a while has both panes again.
  await page.setViewportSize({ width: 390, height: 900 });
  await expect(preview(page)).toHaveCount(0);
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(preview(page)).toBeVisible();
  await expect(contents(page)).toBeVisible();

  // Both panes can be hidden; a narrower window has room for one of them beside the text.
  const width = async () => (await text(page).boundingBox())!.width;
  const between = await width();
  await tool(page, 'Contents').click();
  await expect(contents(page)).toHaveCount(0);
  await tool(page, 'Preview').click();
  await expect(preview(page)).toHaveCount(0);
  await expect(tool(page, 'Preview')).toHaveAttribute('aria-pressed', 'false');
  expect(await width()).toBeGreaterThan(between * 2);
  await page.setViewportSize({ width: 1000, height: 900 });
  await tool(page, 'Preview').click();
  await expect(preview(page)).toBeVisible();
  await tool(page, 'Contents').click();
  await expect(contents(page)).toBeVisible();
  await expect(preview(page)).toHaveCount(0);
  await expectNoAxeViolations(page, 'the editor in a narrower window');
});

test('on a phone the text and its preview take turns, and the page scrolls', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openWritePage(page, 'E2E phone');
  await text(page).fill(LONG);
  await expect(contents(page)).toHaveCount(0);
  await expect(preview(page)).toHaveCount(0);
  for (const name of ['Contents', 'Bold', 'Link', 'Insert image', 'More', 'Preview', 'Close the editor', 'Save']) await expect(tool(page, name)).toBeVisible();
  await expect(tool(page, 'Italic')).toHaveCount(0);
  // The text area is as high as its text.
  expect(await text(page).evaluate((element) => element.scrollHeight - element.clientHeight)).toBeLessThanOrEqual(1);

  await tool(page, 'More').click();
  await expect(page.getByRole('menuitem').first()).toHaveText('Undo');
  await expect(page.getByRole('menuitem', { name: 'Pin the toolbar' })).toHaveCount(1);
  await expectNoAxeViolations(page, 'the editor on a phone with its menu open');
  await page.keyboard.press('Escape');
  await select(page, 'Departure');
  await more(page, 'Italic');
  await expect(text(page)).toHaveValue(/^## \*Departure\*\n/);

  await tool(page, 'Contents').click();
  await contents(page).getByRole('link', { name: 'Arrival' }).click();
  await expect(contents(page)).toHaveCount(0);
  await expect.poll(() => text(page).evaluate((element: HTMLTextAreaElement) => {
    const place = element.value.slice(0, element.selectionStart).split('\n').length / element.value.split('\n').length;
    return Math.abs(element.getBoundingClientRect().top + place * element.offsetHeight) < 400;
  }), { message: 'the page scrolled to the heading' }).toBe(true);

  await page.evaluate(() => window.scrollTo(0, 0));
  await tool(page, 'Preview').click();
  await expect(tool(page, 'Back to the text')).toBeFocused();
  await expect(preview(page).getByRole('heading', { name: 'Arrival' })).toHaveCount(1);
  await expect(text(page)).toBeHidden();
  await expect(tool(page, 'Bold')).toHaveCount(0);
  await tool(page, 'Contents').click();
  await contents(page).getByRole('link', { name: 'Arrival' }).click();
  await expect(preview(page).getByRole('heading', { name: 'Arrival' })).toBeInViewport();
  await expectNoAxeViolations(page, 'the preview on a phone');
  await page.evaluate(() => window.scrollTo(0, 0));
  await tool(page, 'Back to the text').click();
  await expect(text(page)).toHaveValue(/^## \*Departure\*\n/);

  // 300 px with 2× text (UI-12, A11Y-6).
  await tool(page, 'Save').click();
  await expect(page).toHaveURL(/&id=/);
  await page.evaluate(() => window.localStorage.setItem('agt_dispatch_settings', JSON.stringify({ fontScale: '2x', locale: 'en', timeZone: 'Auto' })));
  await page.setViewportSize({ width: 300, height: 900 });
  await page.reload();
  await expect(text(page)).toBeVisible();
  expect(await hasHorizontalScroll(page), 'the editor at 300px with 2× text').toBe(false);
  await tool(page, 'Preview').click();
  await expect(preview(page)).toBeVisible();
  expect(await hasHorizontalScroll(page), 'the preview at 300px with 2× text').toBe(false);
});

test('a draft saves itself on the way out', async ({ page }) => {
  await openWritePage(page, 'E2E leaving');
  await text(page).fill('Written at the last moment.');
  await page.getByRole('banner').getByRole('link').first().click();
  await expect(page).toHaveURL('/');
  await page.goto('/?page=search&author=me');
  await page.getByRole('link', { name: 'E2E leaving' }).first().click();
  await expect(text(page)).toHaveValue('Written at the last moment.');

  await text(page).fill('Changed just before closing.');
  await tool(page, 'Close the editor').click();
  await expect(page).toHaveURL(/\?page=search&author=me$/);
  await page.goBack();
  await expect(text(page)).toHaveValue('Changed just before closing.');
});

test.describe('a draft that cannot be saved', () => {
  // The browser reports the failed request.
  test.use({ pageProblems: async ({ page: _page }, use) => use([]) });

  test('is not lost without a question', async ({ page }) => {
    await openWritePage(page, 'E2E leaving without a connection');
    await tool(page, 'Save').click();
    await expect(page).toHaveURL(/&id=/);
    await page.route('**/api/member/articles/*', (route) => (route.request().method() === 'PUT' ? route.abort() : route.fallback()));
    await text(page).fill('Cannot be saved.');
    await tool(page, 'Close the editor').click();
    const ask = page.getByRole('alertdialog', { name: 'Leave without saving?' });
    await expectNoAxeViolations(page, 'the question before leaving');
    await ask.getByRole('button', { name: 'Keep editing' }).click();
    await expect(text(page)).toHaveValue('Cannot be saved.');
    await tool(page, 'Close the editor').click();
    await ask.getByRole('button', { name: 'Leave without saving' }).click();
    await expect(page).toHaveURL(/\?page=search&author=me$/);
  });
});

test('raw HTML in a text is shown as text: nothing of it is parsed or loaded', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  await openWritePage(page, 'E2E raw HTML');
  for (const body of [
    'Before.\n\n<img src="https://x.example/a.png" alt="x" width="10" />',
    'An inline <img src="https://x.example/b.png" alt="x" /> tag.',
    'Before.\n\n<img src="https://x.example/c.png" alt="x" width="10"></img>',
  ]) {
    await text(page).fill(body);
    await expect(preview(page)).toContainText('<img src="https://x.example/');
    await expect(preview(page).locator('img')).toHaveCount(0);
    await expect(text(page)).toHaveValue(body);
  }
  expect(requests.filter((url) => url.includes('x.example'))).toEqual([]);
});

test('Details: its fields, its errors, and Enter in the title saves', async ({ page }) => {
  await openWritePage(page, 'E2E details');
  await expect(page.getByLabel('Release date')).toHaveCount(0);
  await text(page).fill('Some text.');
  const detailsButton = page.getByRole('button', { name: 'Details', exact: true });
  await detailsButton.click();
  const details = page.getByRole('dialog', { name: 'Article details' });
  await expect(details.getByRole('button', { name: 'Close dialog' })).toBeFocused();
  await expectNoAxeViolations(page, 'the Article details dialog');
  await expectNoScroll(page, 'the Article details dialog');
  // Enter in a field neither saves nor submits the article.
  await details.getByLabel('Location').fill('Euclid');
  await details.getByLabel('Location').press('Enter');
  await expect(details).toBeVisible();
  await expect(page).toHaveURL(/\?page=write/);
  await details.getByLabel('Release date').fill('');
  await page.keyboard.press('Escape');
  await expect(details).toBeHidden();
  await expect(detailsButton).toBeFocused();

  // Submitting with an error only Details shows opens it, and its button says so.
  await page.getByRole('button', { name: 'Submit for review' }).click();
  await expect(details).toBeVisible();
  await expect(details.getByText('Release date is required.')).toBeVisible();
  await details.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: 'Details: check the marked fields' }).click();
  await details.getByLabel('Release date').fill('2999-01-01');
  await details.getByRole('button', { name: 'Done' }).click();
  await expect(page.locator('.title-bar-facts')).toContainText('0 · ');

  await page.getByLabel('Title').press('Enter');
  await expect(page.getByRole('status').filter({ hasText: 'Draft saved.' })).toBeVisible();
  await expect(detailsButton).toBeVisible();
  await expect(page).toHaveURL(/\?page=write&id=/);
});

test('a read-only article can be read, Details included, but not changed', async ({ page, browser }) => {
  await signInAs(page.request, reporter);
  const categories = await (await page.request.get('/api/categories')).json() as { items: { id: string; name: string }[] };
  const title = `E2E read-only ${RUN}`;
  const created = await page.request.post('/api/member/articles', {
    headers: CSRF, data: { title, body: 'Filed and turned down.', releaseDate: '2999-02-03', location: 'Euclid', categoryId: categories.items[0].id },
  });
  expect(created.status(), await created.text()).toBe(201);
  const { article } = await created.json() as { article: { id: string; version: number } };
  const submitted = await page.request.post(`/api/member/articles/${article.id}/submit`, { headers: CSRF, data: { version: article.version } });
  expect(submitted.status(), await submitted.text()).toBe(200);
  // The Admin rejects it: its author may then only redraft or discard it, so the write page is read-only.
  const admin = await browser.newContext({ storageState: ADMIN_STATE });
  const version = (await submitted.json() as { article: { version: number } }).article.version;
  const rejected = await admin.request.post(`/api/admin/articles/${article.id}/reject`, { headers: CSRF, data: { version } });
  expect(rejected.status(), await rejected.text()).toBe(200);
  await admin.close();

  await page.goto(`/?page=write&id=${article.id}`);
  await expect(page.getByText('You cannot change this article in its current status.')).toBeVisible();
  const bar = page.locator('.action-bar');
  await expect(page.getByLabel('Title')).toBeDisabled();
  await expect(page.getByLabel('Category')).toBeDisabled();
  await expect(text(page)).toHaveJSProperty('readOnly', true);
  await expect(bar.getByRole('button', { name: 'Insert image' })).toBeDisabled();
  await expect(bar.getByRole('button', { name: 'Save' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Submit/ })).toHaveCount(0);
  await bar.getByRole('button', { name: 'More' }).click();
  await expect(page.getByRole('menuitem')).toHaveText(['Markdown guide']);
  await page.keyboard.press('Escape');
  // The preview and Details stay open to the reader.
  await expect(preview(page)).toContainText('Filed and turned down.');
  const detailsButton = page.getByRole('button', { name: 'Details', exact: true });
  await expect(detailsButton).toBeEnabled();
  await detailsButton.click();
  const details = page.getByRole('dialog', { name: 'Article details' });
  await expect(details.getByLabel('Location')).toHaveValue('Euclid');
  await expect(details.getByLabel('Location')).toBeDisabled();
  await expect(details.getByRole('button', { name: 'Upload a cover image' })).toBeDisabled();
  await expect(details.getByLabel('Cover image address')).toBeDisabled();
  await expectNoAxeViolations(page, 'a read-only article\'s details');
  await details.getByRole('button', { name: 'Done' }).click();
  await expect(details).toBeHidden();
  await expect(detailsButton).toBeFocused();
});

test('the title area shows an approved article\'s final level, also to a viewer who cannot edit it', async ({ page, browser }) => {
  await signInAs(page.request, reporter);
  const categories = await (await page.request.get('/api/categories')).json() as { items: { id: string }[] };
  const created = await page.request.post('/api/member/articles', {
    headers: CSRF, data: { title: `E2E final level ${RUN}`, body: 'Scheduled.', releaseDate: '2999-03-04', categoryId: categories.items[0].id, suggestedLevel: 0 },
  });
  expect(created.status(), await created.text()).toBe(201);
  const { article } = await created.json() as { article: { id: string; version: number } };
  const submitted = await page.request.post(`/api/member/articles/${article.id}/submit`, { headers: CSRF, data: { version: article.version } });
  expect(submitted.status(), await submitted.text()).toBe(200);
  // The Admin approves it at level 2 for a later date: scheduled, which its Reporter may read but not edit.
  const admin = await browser.newContext({ storageState: ADMIN_STATE });
  const version = (await submitted.json() as { article: { version: number } }).article.version;
  const approved = await admin.request.post(`/api/admin/articles/${article.id}/approve`, {
    headers: CSRF, data: { version, securityLevel: 2, releaseDate: '2999-03-04', categoryId: categories.items[0].id, civilizationId: null, announce: false },
  });
  expect(approved.status(), await approved.text()).toBe(200);
  await admin.close();

  await page.goto(`/?page=write&id=${article.id}`);
  await expect(page.getByLabel('Title')).toBeDisabled();
  const summary = page.locator('.title-bar-facts');
  await expect(summary).toContainText('2 · ');
  await expect(summary).not.toContainText('0 · ');
});
