import { test, expect } from '../../fixtures/fixtures';
import invalidLogins from '../../data/invalid-logins.json';
import { users } from '../../data/users';

test.describe('Login page', { tag: '@regression' }, () => {
  // Test hooks
  test.beforeEach(async ({ loginPage }) => {
    await loginPage.open();
  });

  test('TC-LOGIN-01 shows the sign-in form', { tag: '@smoke' }, async ({ loginPage, page }) => {
    await expect(page).toHaveTitle(/Textile Chain/);
    await expect(loginPage.heading).toBeVisible();
    await expect(loginPage.actorIdInput).toBeVisible();
    await expect(loginPage.passwordInput).toBeVisible();
    await expect(loginPage.signInButton).toBeEnabled();
    await expect(loginPage.heroHeading).toHaveText('Every bale, every bolt, on record.');
  });

  test('TC-LOGIN-02 lists the four supply chain stages (XPath)', async ({ loginPage }) => {
    await expect(loginPage.roleChips).toHaveText(['Farm', 'Textile mill', 'Manufacturer', 'Importer']);
  });

  test('TC-LOGIN-03 password is hidden by default and can be shown', async ({ loginPage }) => {
    await loginPage.passwordInput.fill('secret-value');
    await expect(loginPage.passwordInput).toHaveAttribute('type', 'password');
    await loginPage.togglePasswordVisibility();
    await expect(loginPage.passwordInput).toHaveAttribute('type', 'text');
  });

  test('TC-LOGIN-04 keyboard actions: Tab moves focus, Enter submits', async ({ loginPage, page }) => {
    await loginPage.actorIdInput.click();
    await page.keyboard.type('no-such-actor');
    await page.keyboard.press('Tab');
    await expect(loginPage.passwordInput).toBeFocused();
    await page.keyboard.type('wrong');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/login/);
  });

  // Data-driven testing: one test per row of data/invalid-logins.json
  for (const row of invalidLogins) {
    test(`TC-LOGIN-05 rejects ${row.case}`, async ({ loginPage, page }) => {
      await loginPage.attemptLogin(row.actorId, row.password);
      await expect(page).toHaveURL(/\/login/);
      await expect(loginPage.heading).toBeVisible();
    });
  }

  test('TC-LOGIN-06 valid farmer signs in (waitForURL)', { tag: '@smoke' }, async ({ loginPage, page }) => {
    test.skip(!users.farmer.password, 'FARMER_PASSWORD is not set in .env');
    await loginPage.login(users.farmer.id, users.farmer.password);
    await expect(page).not.toHaveURL(/\/login/);
  });

  test('TC-LOGIN-07 sign-in request returns a response (waitForResponse)', async ({ loginPage, page }) => {
    await loginPage.fill('no-such-actor', 'wrong-password');
    const [response] = await Promise.all([
      page.waitForResponse((r) => r.request().method() === 'POST', { timeout: 20_000 }),
      loginPage.signInButton.click(),
    ]);
    expect(response.status()).toBeLessThan(500);
  });
});
