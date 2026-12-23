import { test, expect } from '@playwright/test';

// Script in the form Playwright Codegen produces.
// Re-record it yourself with:  npm run codegen
// then paste the generated code here (keep this header).
test('CODEGEN-01 recorded: search an unknown batch on the verify page', { tag: '@codegen' }, async ({ page }) => {
  await page.goto('https://textile-chain.vercel.app/login');
  await page.goto('https://textile-chain.vercel.app/verify');
  await page.getByLabel('Certificate number or batch ID').click();
  await page.getByLabel('Certificate number or batch ID').fill('TC-00000000-XXXXX');
  await page.getByRole('button', { name: 'Open certificate' }).click();
  await expect(page.getByText('No certificate or batch matches TC-00000000-XXXXX.')).toBeVisible();
  await page.getByRole('link', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
});
