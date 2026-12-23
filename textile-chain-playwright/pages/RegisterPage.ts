import { Page, Locator, expect } from '@playwright/test';
import { BasePage } from './BasePage';

export type Role = 'Farmer' | 'Textile mill' | 'Manufacturer' | 'Importer';

export class RegisterPage extends BasePage {
  readonly heading: Locator;
  readonly actorIdInput: Locator;
  readonly nameInput: Locator;
  readonly passwordInput: Locator;
  readonly roleSelect: Locator;
  readonly createButton: Locator;
  readonly signInLink: Locator;

  constructor(page: Page) {
    super(page);
    this.heading = page.getByRole('heading', { name: 'Create your account' });
    this.actorIdInput = page.getByLabel('Actor ID');
    this.nameInput = page.getByLabel('Name or company');
    this.passwordInput = page.getByRole('textbox', { name: /^Password/ });
    this.roleSelect = page.getByLabel('Your role in the chain');
    this.createButton = page.getByRole('button', { name: 'Create account' });
    // XPath locator
    this.signInLink = page.locator('xpath=//a[@href="/login" and normalize-space()="Sign in"]');
  }

  async open() {
    await this.goto('/register');
    await expect(this.heading).toBeVisible();
  }

  async fillForm(data: { actorId: string; name: string; password: string; role: Role }) {
    await this.actorIdInput.fill(data.actorId);
    await this.nameInput.fill(data.name);
    await this.passwordInput.fill(data.password);
    await this.roleSelect.selectOption({ label: data.role });
  }

  async roleOptions() {
    return this.roleSelect.locator('option').allTextContents();
  }
}
