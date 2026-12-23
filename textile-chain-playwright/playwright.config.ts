import { defineConfig, devices } from '@playwright/test';
import dotenv from 'dotenv';

dotenv.config();

const BASE_URL = process.env.BASE_URL || 'https://textile-chain.vercel.app';

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 1,
  workers: process.env.CI ? 2 : undefined,
  timeout: 45_000,
  expect: {
    timeout: 10_000,
    toHaveScreenshot: { maxDiffPixelRatio: 0.02, animations: 'disabled' },
  },

  // HTML report + console list + JUnit file for CI
  reporter: [
    ['list'],
    ['html', { outputFolder: 'playwright-report', open: 'never' }],
    ['junit', { outputFile: 'test-results/junit.xml' }],
  ],

  // Evidence of execution: screenshots, video and trace
  use: {
    baseURL: BASE_URL,
    screenshot: 'on',
    video: 'retain-on-failure',
    trace: 'on-first-retry',
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
  },

  projects: [
    // Signs in once per role and saves the session (authentication + session management)
    { name: 'setup', testMatch: /.*\.setup\.ts/ },

    // Cross-browser testing
    { name: 'chromium', use: { ...devices['Desktop Chrome'] }, dependencies: ['setup'], testIgnore: /api\/.*|responsive\/.*/ },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] }, dependencies: ['setup'], testIgnore: /api\/.*|responsive\/.*|visual\/.*/ },
    { name: 'webkit', use: { ...devices['Desktop Safari'] }, dependencies: ['setup'], testIgnore: /api\/.*|responsive\/.*|visual\/.*/ },

    // Responsive design testing on emulated devices
    { name: 'mobile-chrome', use: { ...devices['Pixel 7'] }, testMatch: /responsive\/.*/ },
    { name: 'mobile-safari', use: { ...devices['iPhone 14'] }, testMatch: /responsive\/.*/ },
    { name: 'tablet', use: { ...devices['iPad (gen 7)'] }, testMatch: /responsive\/.*/ },

    // API tests run without a browser
    { name: 'api', testMatch: /api\/.*\.spec\.ts/ },
  ],
});
