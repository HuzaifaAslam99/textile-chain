import { test, expect } from '@playwright/test';
import { LoginPage } from '../../pages/LoginPage';
import { VerifyPage } from '../../pages/VerifyPage';

// Runs on the mobile-chrome, mobile-safari and tablet projects (see playwright.config.ts)
test.describe('Responsive design', { tag: '@responsive' }, () => {
  test('RES-01 login form fits the screen with no sideways scroll', async ({ page }) => {
    const login = new LoginPage(page);
    await login.open();
    await expect(login.signInButton).toBeInViewport();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(overflow).toBeFalsy();
  });

  test('RES-02 verify page input and button are usable', async ({ page }) => {
    const verify = new VerifyPage(page);
    await verify.open();
    await expect(verify.searchInput).toBeVisible();
    await expect(verify.openButton).toBeVisible();
    const box = await verify.openButton.boundingBox();
    // Touch target at least 40 px high
    expect(box!.height).toBeGreaterThanOrEqual(40);
  });

  test('RES-03 screenshot for each device', async ({ page }, testInfo) => {
    await page.goto('/login');
    await testInfo.attach(`login-${testInfo.project.name}`, { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
  });
});

// Custom viewport sizes, independent of the device projects
for (const vp of [{ w: 360, h: 740 }, { w: 768, h: 1024 }, { w: 1440, h: 900 }]) {
  test.describe(`Viewport ${vp.w}x${vp.h}`, { tag: '@responsive' }, () => {
    test.use({ viewport: { width: vp.w, height: vp.h } });
    test(`RES-04 login heading visible at ${vp.w}px`, async ({ page }) => {
      await page.goto('/login');
      await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
    });
  });
}
