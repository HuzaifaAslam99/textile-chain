import { Page, Locator, expect } from '@playwright/test';
import { BasePage } from './BasePage';

/**
 * Role dashboard shown after sign-in.
 * The locators use flexible text patterns. If your dashboard labels differ,
 * record the real ones with `npm run codegen` and update them here only.
 */
export class DashboardPage extends BasePage {
  readonly mainHeading: Locator;
  readonly signOutButton: Locator;
  readonly batchesLink: Locator;
  readonly scoreText: Locator;

  constructor(page: Page) {
    super(page);
    this.mainHeading = page.getByRole('heading').first();
    this.signOutButton = page.getByRole('button', { name: /sign out|log out/i })
      .or(page.getByRole('link', { name: /sign out|log out/i }));
    this.batchesLink = page.getByRole('link', { name: /batch/i }).first();
    this.scoreText = page.getByText(/reliability|score/i).first();
  }

  async open() {
    await this.goto('/');
    await expect(this.page).not.toHaveURL(/\/login/);
    await expect(this.mainHeading).toBeVisible();
  }

  async signOut() {
    await this.signOutButton.first().click();
    await this.page.waitForURL(/\/login/);
  }
}
