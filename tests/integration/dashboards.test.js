// Integration tests: the data behind the dashboards, batch list and reliability page
// (lib/views.js) against the MongoDB test database. Run with: npm run test:integration
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { useTestDatabase, resetDatabase, createActor, disconnect } from "../helpers.js";

useTestDatabase();
const { recordEntry } = await import("../../lib/services.js");
const { dashboardData, actorProfile, batchesOverview } = await import("../../lib/views.js");

let farmer, mill, maker;
before(async () => {
  await resetDatabase();
  farmer = await createActor("v-farmer", "farmer", { verified: true });
  mill = await createActor("v-mill", "mill", { verified: true });
  maker = await createActor("v-maker", "manufacturer", { verified: true });
  await recordEntry({ batchId: "V-1", actor: farmer, body: { grade: "A", quantityKg: 1000, defectRate: 3, receiverId: "v-mill" }, isNewBatch: true });
  await recordEntry({ batchId: "V-1", actor: mill, body: { grade: "A", quantityKg: 600, defectRate: 1, gsm: 180, receiverId: "v-maker" } });
  await recordEntry({ batchId: "V-2", actor: farmer, body: { grade: "B", quantityKg: 50, defectRate: 8, receiverId: "v-mill" }, isNewBatch: true });
  await recordEntry({ batchId: "V-3", actor: farmer, body: { grade: "A", quantityKg: 800, defectRate: 2, receiverId: "v-mill" }, isNewBatch: true });
});
after(disconnect);

test("ATC-57 farmer dashboard: counts, destinations, journeys and activity come from the ledger", async () => {
  const d = await dashboardData({ actorId: "v-farmer", role: "farmer" });
  assert.equal(d.rows.length, 3);
  assert.deepEqual({ ...d.counts, kg: undefined }, { lots: 3, kg: undefined, complete: 0, progress: 2, blockedHere: 1, blockedLater: 0 });
  assert.equal(d.destinations[0].actorId, "v-mill");
  assert.equal(d.destinations[0].kg, 1800);
  assert.equal(d.notSentKg, 50);
  assert.equal(d.rows.find((r) => r.batchId === "V-2").journey.text, "Stopped at the farm");
  assert.equal(d.rows.find((r) => r.batchId === "V-1").journey.text, "At the manufacturer");
  const { honestyScores } = await import("../../lib/services.js");
  const fs = (await honestyScores(["v-farmer"]))["v-farmer"];
  assert.equal(d.score.score, fs.score);
  assert.equal(d.band.label, fs.band);
  assert.deepEqual([fs.total, fs.passed], [3, 2]);
  assert.ok(d.activity.some((a) => a.title === "Received by v-mill"));
  // plain JSON only: nothing that cannot be passed to a client component
  assert.equal(JSON.stringify(d), JSON.stringify(JSON.parse(JSON.stringify(d))));
  assert.ok(!JSON.stringify(d).includes("\"_id\""));
});

test("ATC-58, ATC-61 mill dashboard, reliability profile, batch list and Send to list", async () => {
  const d = await dashboardData({ actorId: "v-mill", role: "mill" }, "V-3");
  assert.deepEqual(d.waiting.map((w) => w.batchId), ["V-3"]);
  assert.equal(d.current.batchId, "V-3");
  assert.equal(d.current.prev.quantityKg, 800);
  assert.ok(Math.abs(d.yieldAvg.value - 0.6) < 1e-9);
  assert.deepEqual(d.yieldRange, [0.3, 0.9]);
  assert.equal(d.suppliers[0].actorId, "v-farmer");
  assert.equal(d.suppliers[0].sent, 2);
  assert.equal(d.suppliers[0].blockedToYou, 1);
  const p = await actorProfile("v-farmer");
  // the history is the score changes recorded in the platform ledger (M4 FE-6)
  assert.equal(p.recorded, true);
  assert.equal(p.history.at(-1).score, p.score.score);
  assert.ok(p.history.every((h) => h.reason && h.hash));
  assert.deepEqual(p.rules.find((r) => r.rule === "defect_rate"), { rule: "defect_rate", run: 3, failed: 1 });
  // ATC-61: the Send to list carries score, verification and history with this sender
  const { receiversFor } = await import("../../lib/services.js");
  const mills = await receiversFor(0, "v-farmer");
  const m = mills.find((r) => r.actorId === "v-mill");
  assert.equal(m.verified, true);
  const ms = (await (await import("../../lib/services.js")).honestyScores(["v-mill"]))["v-mill"];
  assert.equal(m.score, ms.score);
  assert.equal(m.band, ms.band);
  assert.equal(m.lotsSent, 2); // the blocked lot does not count as sent
  assert.ok(m.lastSentAt);
  assert.deepEqual(await receiversFor(3, "v-farmer"), []);
  const all = await batchesOverview({ q: "v-mill" });
  assert.deepEqual(all.rows.map((r) => r.batchId).sort(), ["V-1"]);
  assert.equal(all.rows[0].intact, true);
});
