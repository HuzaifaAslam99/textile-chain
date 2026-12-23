import { Page, Locator, expect } from '@playwright/test';

/** Shared behaviour for every page object. */
export class BasePage {
  readonly page: Page;
  readonly brand: Locator;

  constructor(page: Page) {
    this.page = page;
    // CSS selector example: any element whose text is the product name
    this.brand = page.locator('text=Textile Chain').first();
  }

  async goto(path: string) {
    await this.page.goto(path);
    await this.page.waitForLoadState('domcontentloaded');
  }

  async expectPath(path: string | RegExp) {
    await expect(this.page).toHaveURL(path);
  }

  async title() {
    return this.page.title();
  }
}
