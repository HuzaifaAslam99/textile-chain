import { test, expect } from '../../fixtures/fixtures';

test.describe('Network interception and API mocking', { tag: ['@regression', '@network'] }, () => {
  test('NET-01 block images and fonts, page still works', async ({ page, loginPage }) => {
    await page.route('**/*.{png,jpg,jpeg,svg,woff,woff2}', (route) => route.abort());
    await loginPage.open();
    await expect(loginPage.signInButton).toBeVisible();
  });

  test('NET-02 log every request the login page makes', async ({ page, loginPage }) => {
    const urls: string[] = [];
    page.on('request', (r) => urls.push(r.url()));
    await loginPage.open();
    expect(urls.some((u) => u.includes('/login'))).toBeTruthy();
  });

  test('NET-03 mocked server error on sign-in keeps the user on /login', async ({ page, loginPage }) => {
    // Any POST (the sign-in call) gets a fake 500 response
    await page.route('**/*', async (route) => {
      if (route.request().method() === 'POST') {
        return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'Mocked failure' }) });
      }
      return route.continue();
    });
    await loginPage.open();
    await loginPage.attemptLogin('farmer1', 'any-password');
    await expect(page).toHaveURL(/\/login/);
  });

  test('NET-04 mocked verify page response (route.fulfill)', async ({ page }) => {
    await page.route('**/verify?q=MOCK-123', (route) =>
      route.fulfill({ status: 200, contentType: 'text/html', body: '<h1>Certificate MOCK-123</h1><p>Status: Cleared for Payment</p>' }));
    await page.goto('/verify?q=MOCK-123');
    await expect(page.getByRole('heading', { name: 'Certificate MOCK-123' })).toBeVisible();
    await expect(page.getByText('Cleared for Payment')).toBeVisible();
  });

  test('NET-05 slow network: the page waits and still loads', async ({ page, loginPage }) => {
    await page.route('**/*', async (route) => {
      await new Promise((r) => setTimeout(r, 300));
      await route.continue();
    });
    await loginPage.open();
    await expect(loginPage.heading).toBeVisible();
  });
});
