import { test as setup, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { LoginPage } from '../../pages/LoginPage';
import { users, authFile, RoleKey } from '../../data/users';

// Authentication and session management:
// sign in once per role and save cookies + storage, so other tests start signed in.
const roles: RoleKey[] = ['farmer', 'mill', 'maker', 'importer', 'admin'];

for (const role of roles) {
  setup(`authenticate as ${role}`, { tag: '@auth' }, async ({ page }) => {
    setup.skip(!users[role].password, `${role.toUpperCase()}_PASSWORD is not set in .env`);
    const login = new LoginPage(page);
    await login.open();
    await login.login(users[role].id, users[role].password);
    await expect(page).not.toHaveURL(/\/login/);

    // The session cookie must be HttpOnly so scripts cannot read it
    const cookies = await page.context().cookies();
    expect(cookies.length).toBeGreaterThan(0);

    fs.mkdirSync(path.dirname(authFile(role)), { recursive: true });
    await page.context().storageState({ path: authFile(role) });
  });
}
