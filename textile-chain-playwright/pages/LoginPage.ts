import { Page, Locator, expect } from '@playwright/test';
import { BasePage } from './BasePage';

export class LoginPage extends BasePage {
  readonly heading: Locator;
  readonly actorIdInput: Locator;
  readonly passwordInput: Locator;
  readonly showPasswordButton: Locator;
  readonly signInButton: Locator;
  readonly createAccountLink: Locator;
  readonly heroHeading: Locator;
  readonly roleChips: Locator;

  constructor(page: Page) {
    super(page);
    // Role and label locators (recommended)
    this.heading = page.getByRole('heading', { name: 'Sign in', level: 2 });
    this.actorIdInput = page.getByLabel('Actor ID');
    this.passwordInput = page.getByRole('textbox', { name: /^Password/ });
    this.showPasswordButton = page.getByRole('button', { name: 'Show password' });
    this.signInButton = page.getByRole('button', { name: 'Sign in' });
    // CSS selector locator
    this.createAccountLink = page.locator('a[href="/register"]');
    // XPath locators
    this.heroHeading = page.locator('xpath=//h1[contains(., "Every bale")]');
    this.roleChips = page.locator('xpath=//main//*[self::li or @role="listitem"]');
  }

  async open() {
    await this.goto('/login');
    await expect(this.heading).toBeVisible();
  }

  async fill(actorId: string, password: string) {
    await this.actorIdInput.fill(actorId);
    await this.passwordInput.fill(password);
  }

  /** Signs in and waits until the app leaves the login page. */
  async login(actorId: string, password: string) {
    await this.fill(actorId, password);
    await Promise.all([
      this.page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 30_000 }),
      this.signInButton.click(),
    ]);
  }

  /** Tries to sign in when a failure is expected; stays on /login. */
  async attemptLogin(actorId: string, password: string) {
    await this.fill(actorId, password);
    await this.signInButton.click();
  }

  async togglePasswordVisibility() {
    await this.showPasswordButton.click();
  }
}
