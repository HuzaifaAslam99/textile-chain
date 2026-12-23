import { Page, Locator } from '@playwright/test';

/** Links that join the public pages (a shared component, kept as its own page object). */
export class NavigationComponent {
  readonly page: Page;
  readonly toRegister: Locator;
  readonly toLogin: Locator;

  constructor(page: Page) {
    this.page = page;
    this.toRegister = page.getByRole('link', { name: 'Create an account' });
    this.toLogin = page.getByRole('link', { name: 'Sign in' });
  }

  async goToRegister() {
    await Promise.all([this.page.waitForURL('**/register'), this.toRegister.click()]);
  }

  async goToLogin() {
    await Promise.all([this.page.waitForURL('**/login'), this.toLogin.click()]);
  }
}
