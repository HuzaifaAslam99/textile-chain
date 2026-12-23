import { Page, Locator, expect } from '@playwright/test';
import { BasePage } from './BasePage';

/** Public certificate verification page. No account needed. */
export class VerifyPage extends BasePage {
  readonly heading: Locator;
  readonly searchInput: Locator;
  readonly openButton: Locator;
  readonly errorAlert: Locator;
  readonly signInLink: Locator;
  readonly publicNotice: Locator;

  constructor(page: Page) {
    super(page);
    this.heading = page.getByRole('heading', { name: 'Verify a certificate' });
    this.searchInput = page.getByLabel('Certificate number or batch ID');
    this.openButton = page.getByRole('button', { name: 'Open certificate' });
    // CSS selector: the alert inside the search form
    this.errorAlert = page.locator('search [role="alert"], form [role="alert"]').first();
    this.signInLink = page.getByRole('link', { name: 'Sign in' });
    // XPath locator
    this.publicNotice = page.locator('xpath=//*[normalize-space()="Public verification. No account needed."]');
  }

  async open() {
    await this.goto('/verify');
    await expect(this.heading).toBeVisible();
  }

  /** Searches and waits for the URL to carry the query (auto-waiting with waitForURL). */
  async search(id: string) {
    await this.searchInput.fill(id);
    await Promise.all([
      this.page.waitForURL(/\/verify\?q=|\/certificate|\/c\//),
      this.openButton.click(),
    ]);
  }

  async expectNotFound(id: string) {
    await expect(this.page.getByText(`No certificate or batch matches ${id}.`)).toBeVisible();
  }
}
