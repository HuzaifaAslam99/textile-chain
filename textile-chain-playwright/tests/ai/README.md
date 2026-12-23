# Playwright and AI: MCP and the test agents

This folder holds tests produced by the Playwright AI agents, so they can be compared with the hand-written tests in `tests/e2e`.

## 1. Playwright MCP (Model Context Protocol)
Playwright MCP lets an AI assistant drive a real browser through Playwright.

In VS Code, add to `.vscode/mcp.json`:
```json
{ "servers": { "playwright": { "command": "npx", "args": ["@playwright/mcp@latest"] } } }
```
Then ask the assistant, for example: "Open https://textile-chain.vercel.app/verify, search TC-00000000-XXXXX and tell me what the page shows."

## 2. Set up the agents
```bash
npx playwright init-agents --loop=vscode
```
This adds three agent definitions: **planner**, **generator** and **healer**.

## 3. Planner agent
Ask: "Use the planner to explore the public pages of Textile Chain (/login, /register, /verify) and write a test plan."
Output: a Markdown plan in `specs/` (for example `specs/textile-chain-public-pages.md`).

## 4. Generator agent
Ask: "Use the generator to turn specs/textile-chain-public-pages.md into Playwright tests."
Save the generated tests here as `tests/ai/generated-*.spec.ts`.

## 5. Healer agent
Break one locator on purpose (for example rename `Open certificate` to `Open cert` in a copy of a test), run it, then ask: "Use the healer to fix the failing test."
Record what it changed for the report.

## 6. Comparison
Compare the AI-generated tests with `tests/e2e/verify.spec.ts` on: number of tests, locator quality, use of page objects, assertions, run time and pass rate.
