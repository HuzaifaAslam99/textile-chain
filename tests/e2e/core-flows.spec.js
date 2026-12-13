// End-to-end tests of the core use cases through the browser.
import { test, expect } from "@playwright/test";
import mongoose from "mongoose";
import { resolveMongoUri } from "../../lib/mongo-uri.js";

// Verified-only trading: an account records and receives batches once an administrator has
// verified it. The approval flow itself (documents, details, submit, checklist) is covered by
// the integration tests (ATC-47, ATC-75, ATC-78); here new accounts are marked verified directly
// in the test database so the browser tests can trade.
try { process.loadEnvFile(".env.local"); } catch {}
let db = null;
async function markVerified(actorId) {
  if (!db) {
    const u = new URL(process.env.MONGODB_URI);
    u.pathname = "/textile-chain-test";
    // Same address resolution as the app (lib/db.js): some networks refuse the
    // mongodb+srv DNS lookup, so it is converted using public DNS first.
    db = await mongoose.createConnection(await resolveMongoUri(u.toString())).asPromise();
  }
  await db.collection("actors").updateOne({ actorId }, { $set: { verified: true, verificationStatus: "verified", verifiedAt: new Date() } });
}
test.afterAll(async () => { if (db) await db.close(); db = null; });

const run = Date.now().toString(36);
let n = 0;
const id = (role) => `e2e-${role}-${run}`;          // the account created in ATC-24
const freshId = (role) => `e2e-${role}-${run}-${++n}`; // a new account for every actorPage() call

// Signs up a new actor through the API inside its own browser context.
// The page carries the actor's ID as page.actorId.
async function actorPage(browser, role, { verified = true } = {}) {
  const ctx = await browser.newContext();
  const actorId = freshId(role);
  const res = await ctx.request.post("/api/auth/register", { data: { actorId, name: `E2E ${role} ${n}`, password: "password123", role } });
  expect(res.ok()).toBeTruthy();
  if (verified) await markVerified(actorId);
  const page = await ctx.newPage();
  page.actorId = actorId;
  await page.goto(`/dashboard/${role}`);
  return page;
}

async function fillEntry(scope, { grade, qty, defect, gsm, to }) {
  await scope.getByLabel("Grade").selectOption(grade);
  await scope.getByLabel("Quantity in kg").fill(String(qty));
  await scope.getByLabel(/Trash content %|Defect rate %/).fill(String(defect));
  if (gsm !== undefined) await scope.getByLabel("GSM").fill(String(gsm));
  if (to !== undefined) {
    // Send to is a searchable list: type the actor ID, then pick the match.
    await scope.getByRole("combobox", { name: "Send to" }).fill(to);
    await scope.getByRole("option", { name: new RegExp(to) }).click();
  }
}

// Reloads first so that receivers who signed up after the page opened are listed.
async function registerLot(farmerPage, to) {
  await farmerPage.reload();
  await fillEntry(farmerPage, { grade: "A", qty: 1000, defect: 3, to });
  await farmerPage.getByRole("button", { name: "Register and send" }).click();
  const msg = farmerPage.getByRole("status");
  await expect(msg).toContainText("registered");
  return (await msg.innerText()).match(/TC-[\w-]+/)[0];
}

// Opens the batch in the dashboard's record section (?batch=), fills it and submits.
async function recordStage(page, batchId, values, button = "Record and send") {
  await page.goto(`${new URL(page.url()).pathname}?batch=${batchId}`);
  const section = page.locator("#record");
  await expect(section).toContainText(batchId);
  await fillEntry(section, values);
  await section.getByRole("button", { name: button }).click();
  return section.getByRole("status");
}

test("ATC-24 sign up, sign out and sign in land on the role's own dashboard", async ({ page }) => {
  await page.goto("/register");
  await page.getByLabel("Actor ID").fill(id("signup"));
  await page.getByLabel("Name or company").fill("E2E Mill");
  await page.getByLabel("Password").fill("password123");
  await page.getByLabel("Your role in the chain").selectOption("mill");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/dashboard\/mill$/);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel("Actor ID").fill(id("signup"));
  await page.getByLabel("Password").fill("password123");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/dashboard\/mill$/);
});

test("ATC-25 wrong password is refused with a clear message", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Actor ID").fill(id("signup"));
  await page.getByLabel("Password").fill("not-the-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  // Next.js adds its own empty role="alert" route announcer, so match the message itself.
  await expect(page.getByRole("alert").filter({ hasText: "Wrong actor ID or password" })).toBeVisible();
});

test("ATC-26 signed-out visitor is sent to sign in; a role cannot open another role's dashboard", async ({ page, browser }) => {
  await page.goto("/dashboard/farmer");
  await expect(page).toHaveURL(/\/login$/);
  const mill = await actorPage(browser, "mill");
  await mill.goto("/dashboard/importer");
  await expect(mill).toHaveURL(/\/dashboard\/mill$/);
});

test("ATC-27 farmer registers a cotton lot and it appears in recent entries", async ({ browser }) => {
  const mill = await actorPage(browser, "mill"); // the lot is sent to this mill
  const farmer = await actorPage(browser, "farmer");
  const batchId = await registerLot(farmer, mill.actorId);
  await expect(farmer.getByRole("table")).toContainText(batchId);
  // the live check shows the trash content result before the lot is sent
  await farmer.getByLabel("Trash content %").fill("8");
  await expect(farmer.locator(".gauge-bad")).toContainText("over the 5% limit");
});

test("ATC-28 full chain: blocked dispatch is explained, clean chain passes every stage and is verifiable", async ({ browser }) => {
  const mill = await actorPage(browser, "mill");
  const maker = await actorPage(browser, "manufacturer");
  const importer = await actorPage(browser, "importer");
  const farmer = await actorPage(browser, "farmer");

  // Blocked path: GSM drops from 180 to 150 at the manufacturer.
  const bad = await registerLot(farmer, mill.actorId);
  await expect(await recordStage(mill, bad, { grade: "A", qty: 600, defect: 1, gsm: 180, to: maker.actorId })).toContainText("All quality checks passed");
  const blocked = await recordStage(maker, bad, { grade: "B", qty: 560, defect: 1.5, gsm: 150, to: importer.actorId });
  await expect(blocked).toContainText("recorded and blocked");
  await expect(blocked).toContainText("GSM went from 180 to 150");

  // Clean path through all four stages.
  const good = await registerLot(farmer, mill.actorId);
  // Wait for each stage's confirmation before the next account opens the batch:
  // the next stage only sees it once the entry is saved.
  await expect(await recordStage(mill, good, { grade: "A", qty: 600, defect: 1, gsm: 180, to: maker.actorId })).toContainText("All quality checks passed");
  await expect(await recordStage(maker, good, { grade: "B", qty: 560, defect: 1.5, gsm: 182, to: importer.actorId })).toContainText("All quality checks passed");
  await expect(await recordStage(importer, good, { grade: "B", qty: 555, defect: 1, gsm: 181 }, "Record receipt")).toContainText("All quality checks passed");

  // Verify chain on the batch page.
  await importer.goto(`/batches/${good}`);
  await importer.getByRole("button", { name: "Verify chain" }).click();
  await expect(importer.getByRole("status")).toContainText("Chain intact");

  // Public certificate pages open without an account. Every account in the chain is verified.
  const anon = await (await browser.newContext()).newPage();
  await anon.goto(`/certificate/${good}`);
  await expect(anon.locator(".is-met", { hasText: "No stage is blocked" })).toHaveCount(1);
  await expect(anon.locator(".is-met", { hasText: "verified account" })).toHaveCount(1);
  await anon.goto(`/certificate/${bad}`);
  await expect(anon.locator(".cert-status-title")).toHaveText("Payment not recommended");
  await expect(anon.locator(".is-unmet", { hasText: "No stage is blocked" })).toHaveCount(1);
});

test("ATC-34 a batch sent to one mill is not shown to another mill (FR10.1)", async ({ browser }) => {
  const mill = await actorPage(browser, "mill");
  const otherMill = await actorPage(browser, "mill");
  const maker = await actorPage(browser, "manufacturer");
  const farmer = await actorPage(browser, "farmer");
  const batchId = await registerLot(farmer, mill.actorId);
  await expect(farmer.getByRole("status")).toContainText(`sent to ${mill.actorId}`);
  await mill.reload();
  await expect(mill.locator(".waiting-list li", { hasText: batchId })).toHaveCount(1);
  await otherMill.reload();
  await expect(otherMill.locator(".waiting-list li", { hasText: batchId })).toHaveCount(0);
  // Posting directly to the API as the other mill is refused as well.
  const res = await otherMill.request.post(`/api/batches/${batchId}/entries`,
    { data: { grade: "A", quantityKg: 600, defectRate: 1, gsm: 180, receiverId: maker.actorId } });
  expect(res.status()).toBe(403);
});

test("ATC-52 the public certificate shows its QR code and conditions, and downloads as a PDF (M9 FE-1, FE-2, FE-7)", async ({ browser }) => {
  const importer = await actorPage(browser, "importer");
  const maker = await actorPage(browser, "manufacturer");
  const mill = await actorPage(browser, "mill");
  const farmer = await actorPage(browser, "farmer");
  const post = async (page, url, data) => { const r = await page.request.post(url, { data }); expect(r.ok(), await r.text()).toBeTruthy(); return r.json(); };
  const { batch } = await post(farmer, "/api/batches", { grade: "A", quantityKg: 1000, defectRate: 3, receiverId: mill.actorId });
  await post(mill, `/api/batches/${batch.batchId}/entries`, { grade: "A", quantityKg: 600, defectRate: 1, gsm: 180, receiverId: maker.actorId });
  await post(maker, `/api/batches/${batch.batchId}/entries`, { grade: "B", quantityKg: 560, defectRate: 1.5, gsm: 182, receiverId: importer.actorId });
  await post(importer, `/api/batches/${batch.batchId}/entries`, { grade: "B", quantityKg: 555, defectRate: 1, gsm: 181 });

  const visitor = await (await browser.newContext()).newPage(); // not signed in
  await visitor.goto(`/certificate/${batch.batchId}`);
  await expect(visitor.locator(".cert-qr svg")).toBeVisible();
  await expect(visitor.getByText("Conditions for payment")).toBeVisible();
  // every account in the chain is verified, and the page lists each condition
  await expect(visitor.locator(".is-met", { hasText: "verified account" })).toHaveCount(1);
  const pdf = await visitor.request.get(`/api/certificates/${batch.batchId}/pdf`);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");
});

test("ATC-80 an unverified account is asked to verify and cannot trade; it is not offered as a receiver (FR9.6, FR10.1)", async ({ browser }) => {
  const farmer = await actorPage(browser, "farmer", { verified: false });
  await expect(farmer.getByRole("heading", { name: "Verify your account to start trading" })).toBeVisible();
  await expect(farmer.getByRole("button", { name: "Register and send" })).toHaveCount(0);
  const mill = await actorPage(browser, "mill"); // verified
  const refused = await farmer.request.post("/api/batches", { data: { grade: "A", quantityKg: 1000, defectRate: 3, receiverId: mill.actorId } });
  expect(refused.status()).toBe(403);
  // a verified farmer cannot send to an unverified mill, and does not see it in Send to
  const newMill = await actorPage(browser, "mill", { verified: false });
  const okFarmer = await actorPage(browser, "farmer");
  const toNew = await okFarmer.request.post("/api/batches", { data: { grade: "A", quantityKg: 1000, defectRate: 3, receiverId: newMill.actorId } });
  expect(toNew.status()).toBe(400);
  expect(await toNew.text()).toContain("not verified yet");
  await okFarmer.getByRole("combobox", { name: "Send to" }).fill(newMill.actorId);
  await expect(okFarmer.getByRole("option", { name: new RegExp(newMill.actorId) })).toHaveCount(0);
});

// Decision table for sign-in (FR9.2): two conditions, four rules (L1 to L4), one test case per rule (DT-L1 to DT-L4).
//                          L1     L2     L3     L4
// C1 Actor ID is correct     N      Y      N      Y
// C2 Password is correct     N      N      Y      Y
// Result                   Error  Error  Error  Dashboard
// The error is the same in every case, so it never reveals whether an Actor ID exists.
test("ATC-82 sign-in decision table: only a correct Actor ID with its own password opens the dashboard (FR9.2)", async ({ browser }) => {
  const actorId = `e2e-login-${run}`;
  const password = "correct@123";
  const reg = await (await browser.newContext()).request.post("/api/auth/register", { data: { actorId, name: "E2E Login Farmer", password, role: "farmer" } });
  expect(reg.ok()).toBeTruthy();

  const cases = [
    { tc: "DT-L1", actorId: `e2e-nobody-${run}`, password: "wrong123", ok: false },
    { tc: "DT-L2", actorId, password: "wrong123", ok: false },
    { tc: "DT-L3", actorId: `e2e-nobody-${run}`, password, ok: false },
    { tc: "DT-L4", actorId, password, ok: true },
  ];
  for (const c of cases) {
    const page = await (await browser.newContext()).newPage(); // signed out for every case
    await page.goto("/login");
    await page.getByLabel("Actor ID").fill(c.actorId);
    await page.getByLabel("Password").fill(c.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    if (c.ok) {
      await expect(page, c.tc).toHaveURL(/\/dashboard\/farmer$/);
    } else {
      await expect(page.getByRole("alert").filter({ hasText: "Wrong actor ID or password" }), c.tc).toBeVisible();
      await expect(page, c.tc).toHaveURL(/\/login$/);
    }
    await page.context().close();
  }
});
