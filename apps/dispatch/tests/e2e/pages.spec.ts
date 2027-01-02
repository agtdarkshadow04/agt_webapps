import { ADMIN_STATE, E2E_ADMIN, WIDTHS, expect, expectNoAxeViolations, hasHorizontalScroll, test } from './fixtures';
import { daysAgo, deleteArticles, seedArticles } from './seed';

// Both entries load cleanly, sign-in works through the UI, controls have accessible names, and axe finds no
// WCAG 2.2 AA violations (TEST-6, A11Y-1, A11Y-3, A11Y-5). Console errors and CSP violations fail every test.

test.describe('public page', () => {
  // An article of its own, so that these tests do not depend on what other files leave behind.
  let ids: string[] = [];
  test.beforeAll(() => { ids = seedArticles([{ title: 'A public article for the page tests', releaseDate: daysAgo(1), level: 0 }]); });
  test.afterAll(() => deleteArticles(ids));

  test('loads, links AGT Support, and passes axe', async ({ page }) => {
    await page.goto('/');
    // The front page is the article List (#60), its heading for screen readers only.
    await expect(page.getByRole('heading', { level: 1, name: 'Articles' })).toBeAttached();
    await expect(page).toHaveTitle('AGT Dispatch');
    await expect(page.getByRole('button', { name: 'Settings', exact: true })).toBeVisible();
    const support = page.getByRole('link', { name: 'Report a bug or get support' });
    await expect(support).toHaveAttribute('href', 'https://www.nms-agt.com/support');
    await expect(support).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(page.getByRole('table', { name: 'Articles' })).toBeVisible();
    await expectNoAxeViolations(page, '/');
  });

  test('passes axe with the settings dialog open, and changes the language', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expectNoAxeViolations(page, 'the settings dialog');
    await page.getByLabel('Locale').selectOption('de');
    await expect(page.locator('html')).toHaveAttribute('lang', 'de');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('table', { name: 'Artikel' })).toBeVisible();
  });

  // The AGT Links bar: closed on every view, the ten AGT links first, then Dispatch's own entries.
  test('the AGT Links bar opens with the AGT links, the Atom feed and the copyright line', async ({ page }) => {
    await page.goto('/');
    const footer = page.getByRole('contentinfo');
    const toggle = footer.getByRole('button', { name: 'AGT Links' });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(toggle).toHaveAttribute('title', 'Show the AGT links');
    // Closed, its links are out of reach for the keyboard and screen readers.
    await expect(footer.locator('.footer-body')).toHaveAttribute('inert');
    const home = footer.locator('.footer-links a').first();
    await home.evaluate((link: HTMLElement) => link.focus());
    await expect(home).not.toBeFocused();
    await expectNoAxeViolations(page, 'the closed AGT Links bar');

    await toggle.click();
    const close = footer.getByRole('button', { name: 'Close' });
    await expect(close).toHaveAttribute('aria-expanded', 'true');
    await expect(close).toHaveAttribute('title', 'Hide the AGT links');
    const links = footer.getByRole('navigation', { name: 'Footer links' }).getByRole('link');
    await expect(links).toHaveText([
      'Home', 'About', 'Team', 'Contribute', 'Galactic Archives', 'Engage', 'AGT NAVI', 'Terms', 'Support', 'Copyright', 'Atom feed',
    ], { ignoreCase: true });
    const expected = [
      'https://www.nms-agt.com/', 'https://www.nms-agt.com/about-the-agt', 'https://www.nms-agt.com/team',
      'https://www.nms-agt.com/contribute', 'https://www.nms-agt.com/agt-galactic-archives', 'https://www.nms-agt.com/engage',
      'https://www.nms-agt.com/agt-navi', 'https://www.nms-agt.com/terms', 'https://www.nms-agt.com/support',
      'https://www.nms-agt.com/terms/copyright',
    ];
    for (const [index, href] of expected.entries()) {
      await expect(links.nth(index)).toHaveAttribute('href', href);
      await expect(links.nth(index)).toHaveAttribute('target', '_blank');
      await expect(links.nth(index)).toHaveAttribute('rel', 'noopener noreferrer');
    }
    await expect(links.last()).toHaveAttribute('href', '/api/articles.atom');
    await expect(footer).toContainText(`© ${new Date().getFullYear()} Alliance of Galactic Travellers`, { ignoreCase: true });
    await expectNoAxeViolations(page, 'the open AGT Links bar');
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 800 });
      expect(await hasHorizontalScroll(page), `horizontal scroll at ${width}px`).toBe(false);
      await expect(links.first()).toBeInViewport();
      await expect(footer.locator('.footer-copyright')).toBeInViewport();
    }
  });

  test('the AGT Links bar closes on Escape and when focus moves to the page, but not for a dialog of its own', async ({ page }) => {
    await page.goto('/');
    const footer = page.getByRole('contentinfo');
    const panel = footer.locator('.footer-panel');
    const toggle = footer.locator('.footer-toggle');
    await toggle.click();
    await page.keyboard.press('Escape');
    await expect(panel).not.toHaveClass(/is-open/);
    await expect(toggle).toBeFocused();

    // Opened by keyboard or by pointer, it never covers what gets focus on the page.
    await page.keyboard.press('Enter');
    await expect(panel).toHaveClass(/is-open/);
    await page.keyboard.press('Shift+Tab');
    await expect(panel).not.toHaveClass(/is-open/);
    await expect(toggle).not.toBeFocused();
    await toggle.click();
    await expect(panel).toHaveClass(/is-open/);
    const settings = page.getByRole('button', { name: 'Settings', exact: true });
    await settings.focus();
    await expect(panel).not.toHaveClass(/is-open/);
    await expect(settings).toBeFocused();

    // A dialog opened from the bar takes Escape first, and focus returns to its button in the open bar.
    await toggle.click();
    const embed = footer.getByRole('button', { name: 'Embed headlines' });
    await embed.click();
    const dialog = page.getByRole('dialog', { name: 'Embed headlines' });
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(panel).toHaveClass(/is-open/);
    await expect(embed).toBeFocused();

    // Another view starts with it closed.
    await page.goto('/?page=login');
    await page.goto('/?page=search&q=bar');
    await toggle.click();
    await expect(panel).toHaveClass(/is-open/);
    await page.evaluate(() => { window.history.pushState(null, '', '/'); window.dispatchEvent(new PopStateEvent('popstate')); });
    await expect(panel).not.toHaveClass(/is-open/);
  });

  test('the AGT Links tab never covers the end of the page', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.list-count')).toHaveText(/^Articles: \d+$/);
    const covers = () => page.evaluate(() => {
      window.scrollTo(0, document.documentElement.scrollHeight);
      return document.querySelector('.footer-toggle')!.getBoundingClientRect().top < document.querySelector('main')!.getBoundingClientRect().bottom - 0.5;
    });
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 800 });
      expect(await covers(), `the tab over the page at ${width}px`).toBe(false);
    }
    await page.setViewportSize({ width: 300, height: 800 });
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    expect(await covers(), 'the tab over the page at 300px and 2×').toBe(false);
  });

  // #37: the header's brand is the home link, from every view, by mouse and by keyboard.
  test('the header brand takes the reader home from every view', async ({ page }) => {
    // Home is the List without search words (#60).
    const searchBox = page.getByRole('searchbox', { name: 'Search articles' });
    const home = async () => {
      await expect(page).toHaveURL(/\/$/);
      await expect(searchBox).toHaveValue('');
      await expect(page.locator('.list-count')).toHaveText(/^Articles: \d+$/);
    };
    const brand = page.getByRole('banner').getByRole('link', { name: /Alliance of Galactic Travellers.*home page$/ });
    // A search with words (#55: `?page=search` without filters is the front page itself) and the sign-in page; each
    // has loaded before going home is checked, so a page still loading cannot pass for one without it.
    const views = [
      { path: '/?page=search&q=brand', loaded: page.locator('.list-count').filter({ hasText: /^Articles: \d+$/ }) },
      { path: '/?page=login', loaded: page.getByRole('heading', { level: 1, name: 'Sign in' }) },
    ];
    for (const { path, loaded } of views) {
      await page.goto(path);
      await expect(loaded).toBeVisible();
      await expect(brand).toHaveAttribute('href', '/');
      await brand.click();
      await home();
    }
    await page.goto('/?page=search&q=brand');
    await expect(views[0].loaded).toBeVisible();
    await brand.focus();
    await page.keyboard.press('Enter');
    await home();
    await expectNoAxeViolations(page, '/ after the brand link');
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 800 });
      await expect(brand).toBeVisible();
      expect(await hasHorizontalScroll(page), `horizontal scroll at ${width}px`).toBe(false);
    }
  });
});

test.describe('admin dashboard', () => {
  test('signs in and out through the UI', async ({ page }) => {
    await page.goto('/admin');
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
    await expectNoAxeViolations(page, 'the sign-in screen');
    await page.getByLabel('Username').fill(E2E_ADMIN.username);
    await page.getByLabel('Password').fill('not the password');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('alert')).toContainText('The username or password is incorrect.');
    await page.getByLabel('Password').fill(E2E_ADMIN.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  });

  test.describe('signed in', () => {
    test.use({ storageState: ADMIN_STATE });

    test('every tab loads, names its controls and passes axe', async ({ page }) => {
      await page.goto('/admin');
      const tabs = page.getByRole('tab');
      await expect(tabs.first()).toBeVisible();
      await expect(tabs).toHaveText(['Articles', 'Civilizations', 'Discord', 'Images', 'Members', 'Settings', /Server log/, 'Audit log', 'Backup & restore', 'Account']);
      const count = await tabs.count();
      for (let index = 0; index < count; index += 1) {
        const tab = tabs.nth(index);
        const name = (await tab.textContent())?.trim() ?? '';
        await tab.click();
        await expect(tab).toHaveAttribute('aria-selected', 'true');
        await expect(page.getByRole('tabpanel')).toBeVisible();
        await page.waitForLoadState('networkidle');
        await expectNoAxeViolations(page, `the ${name} tab`);
      }
    });

    test('has the header of the site, its own actions, and tabs for the arrow keys', async ({ page }) => {
      await page.goto('/admin');
      const banner = page.getByRole('banner');
      await expect(page.getByRole('heading', { level: 1, name: 'Admin dashboard' })).toBeFocused();
      await expect(page).toHaveTitle('Admin dashboard · AGT Dispatch');

      // One stop for Tab; the arrows, Home and End move between the tabs and wrap around.
      const tab = (name: string) => page.getByRole('tab', { name, exact: true });
      await tab('Articles').focus();
      for (const [key, name] of [['ArrowRight', 'Civilizations'], ['ArrowLeft', 'Articles'], ['ArrowLeft', 'Account'], ['Home', 'Articles'], ['End', 'Account'], ['ArrowRight', 'Articles']]) {
        await page.keyboard.press(key);
        await expect(tab(name)).toBeFocused();
        await expect(tab(name)).toHaveAttribute('aria-selected', 'true');
      }
      await expect(page.locator('[role="tab"][tabindex="0"]')).toHaveCount(1);

      // The display settings are the site's: a change here shows there.
      await banner.getByRole('button', { name: 'Display preferences' }).click();
      const dialog = page.getByRole('dialog');
      await expectNoAxeViolations(page, 'the dashboard\'s settings dialog');
      await dialog.locator('.locale-select').selectOption('fr');
      await page.keyboard.press('Escape');
      await expect(page.getByRole('tab', { name: 'Membres' })).toBeVisible();
      await banner.locator('.brand-lockup').click();
      await expect(page).toHaveURL('/');
      await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
    });

    test('keeps the error of the short password form in the form', async ({ page }) => {
      await page.goto('/admin');
      await page.getByRole('tab', { name: 'Account' }).click();
      const form = page.getByRole('region', { name: 'Change password' });
      await form.getByLabel('Current password').fill('not the password');
      await form.getByLabel('New password', { exact: true }).fill('a new password 123');
      await form.getByLabel('Confirm password').fill('a different password');
      await form.getByRole('button', { name: 'Change password' }).click();
      await expect(form.getByRole('alert')).toBeVisible();
    });

    test('the site title and the support link follow the dashboard settings', async ({ page }) => {
      const headers = { 'x-agt-request': '1' };
      const set = (values: Record<string, unknown>) => page.request.put('/api/admin/settings', { headers, data: { values } });
      expect((await set({ 'site.title': 'Galactic News', 'site.supportUrl': 'https://support.example.org/' })).status()).toBe(200);
      try {
        await page.goto('/');
        await expect(page).toHaveTitle('Galactic News');
        await expect(page.getByRole('link', { name: 'Report a bug or get support' })).toHaveAttribute('href', 'https://support.example.org/');
        await page.getByRole('button', { name: 'AGT Links' }).click();
        await expect(page.getByRole('contentinfo').getByRole('link', { name: 'Support', exact: true })).toHaveAttribute('href', 'https://support.example.org/');
      } finally {
        expect((await set({ 'site.title': null, 'site.supportUrl': null })).status()).toBe(200);
      }
    });
  });
});
