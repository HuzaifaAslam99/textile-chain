import { test, expect } from '../../fixtures/fixtures';
import { DashboardPage } from '../../pages/DashboardPage';

// Authentication and session management, using sessions saved by auth.setup.ts
test.describe('Signed-in sessions', { tag: ['@regression', '@auth'] }, () => {
  const roles = ['farmer', 'mill', 'maker', 'importer', 'admin'] as const;

  for (const role of roles) {
    test(`TC-SES-01 ${role} opens the app already signed in`, async ({ asRole }) => {
      const page = await asRole(role);
      const dashboard = new DashboardPage(page);
      await dashboard.open();
      await expect(page).not.toHaveURL(/\/login/);
    });
  }

  test('TC-SES-02 session survives a page reload', async ({ asRole }) => {
    const page = await asRole('farmer');
    await page.goto('/');
    await page.reload();
    await expect(page).not.toHaveURL(/\/login/);
  });

  test('TC-SES-03 clearing cookies signs the user out', async ({ asRole }) => {
    const page = await asRole('farmer');
    await page.goto('/');
    await page.context().clearCookies();
    await page.goto('/');
    await expect(page).toHaveURL(/\/login/);
  });

  test('TC-SES-04 session cookie is HttpOnly', async ({ asRole }) => {
    const page = await asRole('farmer');
    await page.goto('/');
    const cookies = await page.context().cookies();
    expect(cookies.some((c) => c.httpOnly)).toBeTruthy();
    // Scripts in the page cannot read an HttpOnly cookie
    const visible = await page.evaluate(() => document.cookie);
    for (const c of cookies.filter((c) => c.httpOnly)) expect(visible).not.toContain(c.value);
  });
});
