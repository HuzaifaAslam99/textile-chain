# Textile Chain: Playwright Testing Framework

Automated tests for **Textile Chain** (https://textile-chain.vercel.app), a tamper-evident quality record platform for the textile supply chain.

## Setup
```bash
npm install
npx playwright install
cp .env.example .env      # then fill in the demo account passwords
```

## Run
| Command | What it runs |
|---|---|
| `npm test` | Everything, all browsers |
| `npm run test:chromium` | Chromium only (fastest) |
| `npm run test:smoke` | Tests tagged @smoke |
| `npm run test:regression` | Tests tagged @regression |
| `npm run test:api` | API tests |
| `npm run test:visual:update` | Saves visual baselines (run once) |
| `npm run test:visual` | Visual comparison |
| `npm run test:responsive` | Mobile, tablet and viewport tests |
| `npm run codegen` | Opens Codegen to record a script |
| `npm run report` | Opens the HTML report |

## Structure
```
pages/        Page Object Model: Base, Login, Register, Verify, Dashboard, Navigation
fixtures/     Custom fixtures (page objects, asRole signed-in pages)
data/         Test data for data-driven tests, demo users read from .env
tests/setup   Sign-in once per role, saved sessions (.auth/)
tests/e2e     Login, register, verify, navigation, session tests
tests/api     API tests (app endpoints + GET/POST/PUT/PATCH/DELETE)
tests/network Interception and mocking
tests/visual  Screenshot comparison
tests/responsive  Device and viewport tests
tests/codegen Script recorded with Codegen
tests/ai      Playwright MCP and Planner/Generator/Healer agents
.github/workflows  CI with GitHub Actions
```

## Topic map
| Topic | Where |
|---|---|
| Locators (CSS, XPath) | pages/*.ts |
| Actions (fill, click, keyboard, select) | login.spec, register.spec |
| Assertions (toBeVisible, toBeHidden, toHaveURL…) | all specs |
| Auto-waiting (waitForURL, waitForResponse) | LoginPage, VerifyPage, login.spec TC-LOGIN-07 |
| Navigation | navigation.spec |
| Hooks | verify.spec (all four), login.spec |
| Groups and tags (@smoke, @regression, @api…) | all specs |
| Codegen | tests/codegen |
| Screenshots and video | playwright.config.ts (`use`) |
| HTML report | playwright.config.ts (`reporter`) |
| POM | pages/ |
| Built-in and custom fixtures | fixtures/fixtures.ts |
| Data-driven | data/*.json, login.spec TC-LOGIN-05, verify.spec TC-VER-02 |
| Authentication and sessions | tests/setup/auth.setup.ts, session.spec |
| Network interception and mocking | tests/network |
| API testing | tests/api |
| Visual regression | tests/visual |
| Cross-browser | projects chromium, firefox, webkit |
| Responsive | tests/responsive, mobile/tablet projects |
| CI/CD | .github/workflows/playwright.yml |
| AI, MCP, agents | tests/ai/README.md |

## CI secrets
Add the demo account IDs and passwords as repository secrets (Settings > Secrets and variables > Actions), with the same names as in `.env.example`.
