import { test, expect } from '../../fixtures/fixtures';

test.describe('Navigation', { tag: '@regression' }, () => {
  test('TC-NAV-01 home redirects signed-out users to login', { tag: '@smoke' }, async ({ page }) => {
    await page.goto('/');
    await page.waitForURL('**/login');
    await expect(page).toHaveURL(/\/login/);
  });

  test('TC-NAV-02 login -> register -> login, then back and forward', async ({ page, nav, loginPage }) => {
    await loginPage.open();
    await nav.goToRegister();
    await expect(page).toHaveURL(/\/register/);
    await nav.goToLogin();
    await expect(page).toHaveURL(/\/login/);
    await page.goBack();
    await expect(page).toHaveURL(/\/register/);
    await page.goForward();
    await expect(page).toHaveURL(/\/login/);
    await page.reload();
    await expect(loginPage.heading).toBeVisible();
  });
});
