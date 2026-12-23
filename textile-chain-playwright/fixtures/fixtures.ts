import { test as base, expect, Page } from '@playwright/test';
import fs from 'fs';
import { LoginPage } from '../pages/LoginPage';
import { RegisterPage } from '../pages/RegisterPage';
import { VerifyPage } from '../pages/VerifyPage';
import { DashboardPage } from '../pages/DashboardPage';
import { NavigationComponent } from '../pages/NavigationComponent';
import { authFile, RoleKey } from '../data/users';

type PageObjects = {
  loginPage: LoginPage;
  registerPage: RegisterPage;
  verifyPage: VerifyPage;
  dashboardPage: DashboardPage;
  nav: NavigationComponent;
  /** Custom fixture: a page already signed in as the given role. */
  asRole: (role: RoleKey) => Promise<Page>;
};

export const test = base.extend<PageObjects>({
  loginPage: async ({ page }, use) => { await use(new LoginPage(page)); },
  registerPage: async ({ page }, use) => { await use(new RegisterPage(page)); },
  verifyPage: async ({ page }, use) => { await use(new VerifyPage(page)); },
  dashboardPage: async ({ page }, use) => { await use(new DashboardPage(page)); },
  nav: async ({ page }, use) => { await use(new NavigationComponent(page)); },

  asRole: async ({ browser }, use, testInfo) => {
    const opened: Array<{ close: () => Promise<void> }> = [];
    await use(async (role: RoleKey) => {
      const file = authFile(role);
      if (!fs.existsSync(file)) testInfo.skip(true, `No saved session for ${role}. Fill .env and run the setup project.`);
      const context = await browser.newContext({ storageState: file });
      opened.push(context);
      return context.newPage();
    });
    for (const c of opened) await c.close();
  },
});

export { expect };
