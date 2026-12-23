import { test, expect } from '../../fixtures/fixtures';
import unknownIds from '../../data/unknown-certificates.json';

test.describe('Public certificate verification', { tag: ['@regression', '@public'] }, () => {
  // All four hooks shown here
  test.beforeAll(async () => {
    console.log('Verification suite started');
  });

  test.beforeEach(async ({ verifyPage }) => {
    await verifyPage.open();
  });

  test.afterEach(async ({ page }, testInfo) => {
    // Attach a screenshot of the final state to the HTML report
    await testInfo.attach('final-state', { body: await page.screenshot(), contentType: 'image/png' });
  });

  test.afterAll(async () => {
    console.log('Verification suite finished');
  });

  test('TC-VER-01 page opens without an account', { tag: '@smoke' }, async ({ verifyPage }) => {
    await expect(verifyPage.publicNotice).toBeVisible();
    await expect(verifyPage.searchInput).toHaveAttribute('placeholder', /TC-/);
    await expect(verifyPage.errorAlert).toBeHidden();
  });

  for (const row of unknownIds) {
    test(`TC-VER-02 unknown ${row.case} shows a warning`, async ({ verifyPage, page }) => {
      await verifyPage.search(row.id);
      await expect(page).toHaveURL(new RegExp(`q=${encodeURIComponent(row.id)}`));
      await verifyPage.expectNotFound(row.id);
      await expect(page.getByText('A number that matches nothing may be forged.')).toBeVisible();
    });
  }

  test('TC-VER-03 search value stays in the box after searching', async ({ verifyPage }) => {
    await verifyPage.search('TC-00000000-XXXXX');
    await expect(verifyPage.searchInput).toHaveValue('TC-00000000-XXXXX');
  });

  test('TC-VER-04 direct link with ?q= works (navigation)', async ({ page, verifyPage }) => {
    await page.goto('/verify?q=TC-00000000-XXXXX');
    await verifyPage.expectNotFound('TC-00000000-XXXXX');
  });

  test('TC-VER-05 "Sign in" link leads to login', async ({ verifyPage, page }) => {
    await verifyPage.signInLink.click();
    await page.waitForURL('**/login');
    await expect(page).toHaveURL(/\/login/);
  });
});
