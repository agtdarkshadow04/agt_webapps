import type { Page } from '@playwright/test';
import { ADMIN_STATE, expect, expectGoodPage, hasHorizontalScroll, test } from './fixtures';

// What a member changes in a log that others already have is a private draft until it is saved (agt_webapps#80).

const CSRF = { 'x-agt-request': '1' };
const PASSWORD = 'drafts e2e password 1';
const MEMBERS = [['drafts.traveller', 'Dana', 'Traveller'], ['drafts.archivist', 'Dario', 'Archivist'], ['drafts.manager', 'Dunja', 'Manager'], ['drafts.manager2', 'Dmitri', 'Manager']];
const [TRAVELLER, ARCHIVIST, MANAGER, OTHER_MANAGER] = MEMBERS.map(([username]) => username);

test.beforeAll(async ({ browser }) => {
  const admin = await browser.newContext({ storageState: ADMIN_STATE });
  for (const [username, displayName, role] of MEMBERS) {
    const created = await admin.request.post('/api/admin/members', { headers: CSRF, data: { username, displayName, role, password: PASSWORD } });
    // A worker that runs again finds the members of the first run.
    if (created.status() !== 201) expect(await created.text()).toContain('"code":"duplicate"');
  }
  await admin.close();
});

async function signIn(page: Page, username: string) {
  await page.request.post('/api/member/logout', { headers: CSRF });
  const response = await page.request.post('/api/member/login', { headers: CSRF, data: { username, password: PASSWORD } });
  expect(response.status(), await response.text()).toBe(200);
}

/** A published log of the Traveller, through the API. The page is signed in as the Archivist afterwards. */
async function publishedLog(page: Page, title: string): Promise<string> {
  const post = async (path: string, data: object) => {
    const response = await page.request.post(`/api/member/logs${path}`, { headers: CSRF, data });
    expect(response.ok(), await response.text()).toBe(true);
    return (await response.json() as { log: { id: string; version: number } }).log;
  };
  await signIn(page, TRAVELLER);
  const draft = await post('', {
    title, body: 'The first words.', startDate: '2025-05-05', endDate: '', significance: 'Low', eventType: 'Lore', galaxy: 'Hyades', region: '', system: '', planet: '',
    coordinates: '', planetIndex: null, reportingTraveller: '', mentionedTravellers: '', mentionedCivilizations: '', links: [], images: [],
  });
  const submitted = await post(`/${draft.id}/submit`, { version: draft.version });
  await signIn(page, ARCHIVIST);
  await post(`/${draft.id}/publish`, { version: submitted.version, notify: false });
  return draft.id;
}

// The other tests begin with an empty archive.
test.afterEach(async ({ page }) => {
  await signIn(page, ARCHIVIST);
  const { items } = await (await page.request.get('/api/member/logs')).json() as { items: { id: string; title: string; version: number }[] };
  for (const { id, title, version } of items.filter(({ title }) => title.startsWith('Drafts of'))) {
    expect((await page.request.delete(`/api/member/logs/${id}?version=${version}`, { headers: CSRF })).status(), title).toBe(204);
  }
});

const body = (page: Page) => page.getByRole('textbox', { name: 'Text', exact: true });
const kept = (page: Page) => page.getByText('Draft saved. Only you can see it.');
const myDrafts = (page: Page) => page.getByRole('banner').getByRole('link', { name: /My drafts/ });
const discardButton = (page: Page) => page.getByRole('button', { name: 'Discard the draft' });
const save = async (page: Page) => {
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Changes saved.')).toBeVisible();
};

test('a Manager goes on with a change later, and everyone reads the log as it was until it is saved', async ({ page }) => {
  const id = await publishedLog(page, 'Drafts of a Distant Comet');
  await signIn(page, MANAGER);
  await page.goto(`/?page=write&id=${id}`);
  await expect(discardButton(page)).toBeDisabled();
  await expect(myDrafts(page)).toHaveCount(0);
  await body(page).fill('The second words.');
  await expect(kept(page)).toBeVisible();
  await expect(myDrafts(page)).toContainText('1');
  await expectGoodPage(page, 'the form with a private draft');

  // Close keeps what was typed last, without asking.
  await body(page).fill('The third words.');
  await page.getByRole('button', { name: 'Close the editor' }).click();
  await expect(page.locator('.reader-text')).toContainText('The first words.');

  await myDrafts(page).click();
  await expect(page.getByRole('heading', { level: 1, name: 'My drafts' })).toBeVisible();
  await expectGoodPage(page, 'My drafts');
  await page.getByRole('link', { name: 'Your logs that are not submitted yet' }).click();
  await expect(page).toHaveURL(/status=draft/);
  await page.goBack();
  await page.getByRole('link', { name: 'Drafts of a Distant Comet' }).click();
  await expect(body(page)).toHaveValue('The third words.');
  await save(page);
  await expect(myDrafts(page)).toHaveCount(0);
  await expect(discardButton(page)).toBeDisabled();

  await body(page).fill('The fourth words.');
  await expect(kept(page)).toBeVisible();
  await discardButton(page).click();
  await page.getByRole('alertdialog', { name: 'Discard the draft' }).getByRole('button', { name: 'Discard the draft' }).click();
  await expect(body(page)).toHaveValue('The third words.');
  await expect(myDrafts(page)).toHaveCount(0);
});

test('a Traveller writes a proposed change in two sittings, and only then the Archivists get it', async ({ page }) => {
  const id = await publishedLog(page, 'Drafts of a Hidden Moon');
  const proposal = async () => (await (await page.request.get(`/api/member/logs/${id}`)).json() as { proposal: { content: { body: string } } | null }).proposal?.content.body;
  await signIn(page, TRAVELLER);
  await page.goto(`/?page=write&id=${id}`);
  await body(page).fill('The moon is green.');
  await expect(kept(page)).toBeVisible();
  expect(await proposal()).toBeUndefined();
  await page.reload();
  await expect(body(page)).toHaveValue('The moon is green.');
  await body(page).fill('The moon is blue.');
  await page.getByRole('button', { name: 'Submit the revision' }).click();
  await expect(page).toHaveURL(new RegExp(`\\?log=${id}$`));
  await expect(page.getByText('Revision waiting for review')).toBeVisible();
  await expect(page.locator('.notification-bar')).toBeVisible();
  await expect(myDrafts(page)).toHaveCount(0);
  expect(await proposal()).toBe('The moon is blue.');

  // An Archivist changes the proposal while its author goes on.
  await page.goto(`/?page=write&id=${id}`);
  await body(page).fill('The moon is red.');
  await expect(kept(page)).toBeVisible();
  await signIn(page, ARCHIVIST);
  await page.goto(`/?page=write&id=${id}`);
  await body(page).fill('The moon is grey.');
  await page.getByRole('button', { name: 'Update the revision' }).click();
  await expect(page).toHaveURL(new RegExp(`\\?log=${id}$`));
  await signIn(page, TRAVELLER);
  await page.goto(`/?page=write&id=${id}`);
  await expect(body(page)).toHaveValue('The moon is red.');
  await page.getByRole('button', { name: 'Update the revision' }).click();
  const dialog = page.getByRole('dialog', { name: 'Compare the versions' });
  await expect(dialog.locator('del')).toContainText('The moon is grey.');
  await dialog.getByRole('button', { name: 'Keep my version' }).click();
  await page.getByRole('button', { name: 'Update the revision' }).click();
  await expect(page).toHaveURL(new RegExp(`\\?log=${id}$`));
  expect(await proposal()).toBe('The moon is red.');
});

test.describe('a change that somebody else made meanwhile', () => {
  // The server's refusal of the late save is an error in the console.
  test.use({ pageProblems: async ({ page: _page }, use) => use([]) });

  test('is compared before it is replaced', async ({ page, browser }) => {
    const id = await publishedLog(page, 'Drafts of a Lost Freighter');
    await signIn(page, MANAGER);
    await page.goto(`/?page=write&id=${id}`);
    await body(page).fill('One freighter was seen.');
    await expect(kept(page)).toBeVisible();

    const context = await browser.newContext();
    const other = await context.newPage();
    await signIn(other, OTHER_MANAGER);
    await other.goto(`/?page=write&id=${id}`);
    await body(other).fill('Two freighters were seen.');
    await save(other);
    await context.close();

    await page.getByRole('button', { name: 'Save', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Compare the versions' });
    await expect(dialog.locator('del')).toContainText('Two freighters were seen.');
    await expect(dialog.locator('ins')).toContainText('One freighter was seen.');
    await expectGoodPage(page, 'the comparison');
    await dialog.getByRole('button', { name: 'Keep my version' }).click();
    await expect(page.getByText('This was changed after you started.')).toHaveCount(0);
    await save(page);
    await expect(myDrafts(page)).toHaveCount(0);
  });
});

test('the header with My drafts fits at 300 px with the 2× text size', async ({ page }) => {
  const id = await publishedLog(page, 'Drafts of a Narrow Gate');
  await page.addInitScript(() => localStorage.setItem('agt_htf_operations_log_settings', JSON.stringify({ fontScale: '2x', locale: 'en', timeZone: 'Auto' })));
  await signIn(page, MANAGER);
  await page.goto(`/?page=write&id=${id}`);
  await body(page).fill('The gate is narrow.');
  await expect(myDrafts(page)).toBeVisible();
  await page.setViewportSize({ width: 300, height: 900 });
  expect(await hasHorizontalScroll(page), 'the header at 300px and 2×').toBe(false);
});
