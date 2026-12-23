import { test, expect } from '../../fixtures/fixtures';

// Visual regression: the first run saves baseline images (npm run test:visual:update);
// later runs compare against them and fail if the page changes.
test.describe('Visual regression', { tag: '@visual' }, () => {
  test('VIS-01 login page matches the baseline', async ({ loginPage, page }) => {
    await loginPage.open();
    await expect(page).toHaveScreenshot('login.png', { fullPage: true });
  });

  test('VIS-02 register page matches the baseline', async ({ registerPage, page }) => {
    await registerPage.open();
    await expect(page).toHaveScreenshot('register.png', { fullPage: true });
  });

  test('VIS-03 verify page matches the baseline', async ({ verifyPage, page }) => {
    await verifyPage.open();
    await expect(page).toHaveScreenshot('verify.png', { fullPage: true });
  });

  test('VIS-04 sign-in card component matches the baseline', async ({ loginPage }) => {
    await loginPage.open();
    await expect(loginPage.signInButton).toHaveScreenshot('sign-in-button.png');
  });
});
