import type { Page } from '@playwright/test';
import { ADMIN_STATE, E2E_DISCORD_PORT, expect, expectGoodPage, expectNoAxeViolations, test } from './fixtures';

const CSRF = { 'x-agt-request': '1' };
const PASSWORD = 'dashboard e2e password 1';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const TITLE = 'Second Survey of Outer Zehkovs';

test.use({ storageState: ADMIN_STATE });

const announcements = async (page: Page, value: boolean | null) => {
  const response = await page.request.put('/api/admin/settings', { headers: CSRF, data: { values: { 'discord.announce.enabled': value } } });
  expect(response.status(), await response.text()).toBe(200);
};
const region = (page: Page, name: string) => page.getByRole('region', { name, exact: true });

/** A log with an uploaded image that waits for review, written by a new Traveller. */
async function submitLog(page: Page, username: string, title: string) {
  const { request } = page;
  await request.post('/api/admin/members', { headers: CSRF, data: { username, displayName: username, role: 'Traveller', password: PASSWORD } });
  expect((await request.post('/api/member/login', { headers: CSRF, data: { username, password: PASSWORD } })).status()).toBe(200);
  const upload = await request.post('/api/member/uploads', { headers: CSRF, multipart: { file: { name: 'map.png', mimeType: 'image/png', buffer: PNG } } });
  expect(upload.status(), await upload.text()).toBe(201);
  const { url } = await upload.json() as { url: string };
  const created = await request.post('/api/member/logs', {
    headers: CSRF,
    data: {
      title, body: 'We mapped forty-one systems.', startDate: '2026-06-20', endDate: '', significance: 'Major', eventType: 'Lore', galaxy: 'Hyades', region: 'Zehkovs',
      system: '', planet: '', coordinates: '', planetIndex: null, reportingTraveller: '', mentionedTravellers: 'Fulgre', mentionedCivilizations: '', links: [],
      images: [{ url, caption: 'The map', credit: '' }],
    },
  });
  expect(created.status(), await created.text()).toBe(201);
  const { log } = await created.json() as { log: { id: string; version: number } };
  const submitted = await request.post(`/api/member/logs/${log.id}/submit`, { headers: CSRF, data: { version: log.version } });
  expect(submitted.status(), await submitted.text()).toBe(200);
  await request.post('/api/member/logout', { headers: CSRF });
  return log.id;
}

test('the Admin reads a log in review with its image, and publishes it with an announcement', async ({ page }) => {
  await announcements(page, true);
  try {
    const id = await submitLog(page, 'dashboard.traveller', TITLE);
    await page.goto('/admin');
    await page.getByRole('tab', { name: 'Operations logs' }).click();
    const tab = region(page, 'Operations logs');
    await tab.getByLabel('Status').selectOption('submitted');
    await expect(tab.getByRole('listitem').filter({ hasText: TITLE })).toContainText('Reported by dashboard.traveller');
    await expectGoodPage(page, 'the Operations logs tab');

    await tab.getByRole('button', { name: `View: ${TITLE}` }).click();
    const log = region(page, TITLE);
    await expect(log.getByRole('heading', { name: TITLE })).toBeFocused();
    await expect(log.getByText('We mapped forty-one systems.')).toBeVisible();
    await expect(log.locator('.log-image')).toHaveJSProperty('naturalWidth', 1);
    await expectGoodPage(page, 'a log in the dashboard');

    await log.getByRole('button', { name: 'Publish', exact: true }).click();
    const question = page.getByRole('alertdialog', { name: 'Publish' });
    await expect(question.getByLabel('Notify Discord')).toBeChecked();
    await expectNoAxeViolations(page, 'the question before publishing');
    await question.getByRole('button', { name: 'Publish' }).click();
    await expect(log.getByText('Published', { exact: true }).first()).toBeVisible();
    await expect(log.locator('.review-history')).toContainText('Published · ');
    await expect(log.getByRole('button', { name: 'Publish', exact: true })).toHaveCount(0);
    expect((await page.request.get(`/api/logs/${id}`)).status()).toBe(200);

    // Back in the list, the focus is where it was.
    await log.getByRole('button', { name: 'All logs' }).click();
    await expect(region(page, 'Published CSV').getByRole('row').nth(1)).toBeVisible();
    await expectGoodPage(page, 'the published CSV');
    await tab.getByLabel('Status').selectOption('published');
    await expect(tab.getByRole('listitem').filter({ hasText: TITLE })).toBeVisible();
    await tab.getByRole('button', { name: `View: ${TITLE}` }).click();
    await log.getByRole('button', { name: 'All logs' }).click();
    await expect(tab.getByRole('button', { name: `View: ${TITLE}` })).toBeFocused();

    await page.getByRole('tab', { name: 'Discord' }).click();
    // Whether the sender has already run or not.
    await expect(region(page, 'Announcements')).toContainText(/Waiting: 1 · Sent: 0|Waiting: 0 · Sent: 1/);

    await page.getByRole('tab', { name: 'Operations logs' }).click();
    await tab.getByRole('button', { name: `View: ${TITLE}` }).click();
    await page.getByRole('button', { name: 'More actions' }).click();
    await page.getByRole('menuitem', { name: 'Delete', exact: true }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByText('Log deleted.')).toBeVisible();
    await expect(tab.getByRole('button', { name: `View: ${TITLE}` })).toHaveCount(0);
  } finally {
    await announcements(page, null);
  }
});

test('the Discord tab tells what is missing, and sends a test message', async ({ page, playwright }) => {
  await page.goto('/admin');
  await page.getByRole('tab', { name: 'Discord' }).click();
  const announce = region(page, 'Announcements');
  await expect(announce.getByText('Off: nothing is sent.')).toBeVisible();
  await expect(announce.getByRole('button', { name: 'Send a test message' })).toBeDisabled();
  await announcements(page, true);
  try {
    await page.getByRole('button', { name: 'Refresh' }).click();
    await announce.getByRole('button', { name: 'Send a test message' }).click();
    await expect(page.getByRole('banner').getByRole('status')).toContainText('The test message was sent to Announcements.');
    const discord = await playwright.request.newContext();
    expect(await (await discord.get(`http://127.0.0.1:${E2E_DISCORD_PORT}/messages`)).json()).not.toHaveLength(0);
    await discord.dispose();
    expect(await page.content()).not.toContain('e2e-announce-token');
    await expectGoodPage(page, 'the Discord tab');
  } finally {
    await announcements(page, null);
  }
});
