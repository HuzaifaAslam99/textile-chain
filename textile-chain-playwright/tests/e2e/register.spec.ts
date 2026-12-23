import { test, expect } from '../../fixtures/fixtures';

test.describe('Registration page', { tag: '@regression' }, () => {
  test.beforeEach(async ({ registerPage }) => {
    await registerPage.open();
  });

  test('TC-REG-01 shows every field of the form', { tag: '@smoke' }, async ({ registerPage }) => {
    await expect(registerPage.actorIdInput).toBeVisible();
    await expect(registerPage.nameInput).toBeVisible();
    await expect(registerPage.passwordInput).toBeVisible();
    await expect(registerPage.roleSelect).toBeVisible();
    await expect(registerPage.createButton).toBeVisible();
  });

  test('TC-REG-02 role list offers the four trading roles only', async ({ registerPage }) => {
    const options = await registerPage.roleOptions();
    expect(options).toEqual(['Choose a role', 'Farmer', 'Textile mill', 'Manufacturer', 'Importer']);
    // The administrator role cannot be chosen at sign-up
    expect(options).not.toContain('Administrator');
  });

  test('TC-REG-03 user can fill the form and pick a role (select action)', async ({ registerPage }) => {
    await registerPage.fillForm({ actorId: 'pw-demo-actor', name: 'Playwright Demo', password: 'Demo-pass-123', role: 'Textile mill' });
    await expect(registerPage.roleSelect).toHaveValue(/.+/);
    await expect(registerPage.actorIdInput).toHaveValue('pw-demo-actor');
    // We do not submit, so no real account is created on the live site
  });

  test('TC-REG-04 empty form is not accepted', async ({ registerPage, page }) => {
    await registerPage.createButton.click();
    await expect(page).toHaveURL(/\/register/);
  });

  test('TC-REG-05 "Sign in" link goes back to login (XPath + navigation)', async ({ registerPage, page }) => {
    await registerPage.signInLink.click();
    await page.waitForURL('**/login');
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  });
});
