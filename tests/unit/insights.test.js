// Unit tests: score bands, score history, batch journeys, yields and the activity feed
// shown on the dashboards and the reliability page (Module 4, Module 1 FE-6).
import { test } from "node:test";
import assert from "node:assert/strict";
import { band, journey, averageYield, activityFeed, ago } from "../../lib/insights.js";

const E = (stage, actorId, o = {}) => ({ batchId: "TC-1", stage, actorId, passed: true, grade: "B", quantityKg: 1000, defectRate: 1, gsm: null, checks: [], timestamp: `2026-12-0${stage + 1}T10:00:00.000Z`, ...o });

test("ATC-53 score bands follow the SRS boundaries: 85, 60 (M4)", () => {
  assert.equal(band(100).label, "Highly Reliable");
  assert.equal(band(85).label, "Highly Reliable");
  assert.equal(band(84).label, "Consistent");
  assert.equal(band(60).label, "Consistent");
  assert.equal(band(59).label, "Needs Review");
  assert.equal(band(0).label, "Needs Review");
  assert.equal(band(null).label, "No score yet");
});

test("ATC-55 journey describes how far a batch got and where it stopped (M1)", () => {
  assert.deepEqual(journey([E(0, "f")], "in_progress"), { segments: ["done", "waiting", "waiting", "waiting"], text: "At the textile mill", failedAt: -1 });
  assert.equal(journey([E(0, "f", { passed: false })], "blocked").text, "Stopped at the farm");
  const blocked = journey([E(0, "f"), E(1, "m"), E(2, "k", { passed: false })], "blocked");
  assert.deepEqual(blocked.segments, ["done", "done", "failed", "waiting"]);
  assert.equal(blocked.text, "Blocked at the manufacturer");
  assert.equal(journey([E(0, "f"), E(1, "m"), E(2, "k"), E(3, "i")], "complete").text, "Reached the importer");
  // average yield over entries that have a previous stage
  const y = averageYield([[{ quantityKg: 600 }, { quantityKg: 1000 }], [{ quantityKg: 800 }, { quantityKg: 1000 }]]);
  assert.equal(y.count, 2);
  assert.ok(Math.abs(y.value - 0.7) < 1e-9);
  // measured from the weight that arrived when the receiver recorded it (FR7.4)
  assert.ok(Math.abs(averageYield([[{ quantityKg: 480, receivedKg: 800 }, { quantityKg: 1000 }]]).value - 0.6) < 1e-9);
  assert.equal(averageYield([]), null);
});

test("ATC-56 activity feed shows the actor's own entries, receipt downstream and blocks, newest first (M1)", () => {
  const entries = [
    E(0, "farmer1", { receiverId: "mill1", timestamp: "2026-12-01T10:00:00Z" }),
    E(1, "mill1", { receiverId: "maker1", quantityKg: 600, timestamp: "2026-12-02T10:00:00Z" }),
    E(2, "maker1", { passed: false, receiverId: "import1", checks: [{ rule: "gsm_match", passed: false, detail: "GSM went from 180 to 150" }], timestamp: "2026-12-03T10:00:00Z" }),
    { batchId: "TC-1", seq: 3, actorId: "import1", event: { type: "dispute_filed", disputeId: "D-1", against: "farmer1" }, timestamp: "2026-12-04T10:00:00Z" },
  ];
  const names = { farmer1: "Ahmed Raza", mill1: "Faisalabad Textile Mill", maker1: "Lahore Garments" };
  const feed = activityFeed("farmer1", entries, names);
  assert.deepEqual(feed.map((f) => f.title), ["Dispute D-1 filed against you", "Blocked at the manufacturer", "Received by Faisalabad Textile Mill", "Lot registered and sent to Faisalabad Textile Mill"]);
  assert.equal(feed[1].tone, "bad");
  assert.match(feed[1].detail, /GSM went from 180 to 150/);
  // the mill sees the lot sent to it and its own entry
  const mill = activityFeed("mill1", entries, names).map((f) => f.title);
  assert.ok(mill.includes("Sent to you by Ahmed Raza"));
  assert.ok(mill.includes("Recorded and sent to Lahore Garments"));
  assert.equal(ago("2026-12-12T09:00:00Z", new Date("2026-12-12T11:00:00Z")), "2 h ago");
});
