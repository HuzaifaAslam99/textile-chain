// End-to-end tests. Starts the app against the "textile-chain-test" database.
// Run: npx playwright install chromium   (once)   then   npm run test:e2e
import { defineConfig } from "@playwright/test";

try { process.loadEnvFile(".env.local"); } catch {}
const testUri = (() => {
  if (!process.env.MONGODB_URI) return undefined;
  const u = new URL(process.env.MONGODB_URI);
  u.pathname = "/textile-chain-test";
  return u.toString();
})();

export default defineConfig({
  testDir: "tests/e2e",
  // Atlas round trips and first-time page compiles in dev mode are slow,
  // so allow 3 minutes per test and 20 s for each on-screen check.
  timeout: 180_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"], ["html", { open: "never" }]],
  use: { baseURL: "http://localhost:3100", trace: "retain-on-failure", screenshot: "only-on-failure" },
  webServer: {
    command: "npm run dev -- -p 3100",
    url: "http://localhost:3100/login",
    timeout: 120_000,
    reuseExistingServer: false,
    env: { MONGODB_URI: testUri, JWT_SECRET: process.env.JWT_SECRET || "e2e-secret", LEDGER_KEY: process.env.LEDGER_KEY || "e2e-ledger-key" },
  },
});
