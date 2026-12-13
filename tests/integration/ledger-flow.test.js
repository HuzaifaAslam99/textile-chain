// Integration tests: Module 1 (ledger) <-> Module 2 rules <-> Module 4 (score)
// <-> Module 9 (certificate) through the service layer and a real MongoDB.
// Run: npm run test:integration
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { useTestDatabase, resetDatabase, createActor, disconnect } from "../helpers.js";

useTestDatabase();
// These tests cover the ledger and rule flow; the minimum-score rule of the
// certificate is tested on its own in certification.test.js.
process.env.CERT_MIN_SCORE = "0";
const { recordEntry, verifyBatch, certificateFor, honestyScores, AppError } = await import("../../lib/services.js");
const { LedgerEntry } = await import("../../lib/models.js");

let farmer, mill, maker, importer;
// Each stage names the actor it sends the batch to (FR10.1); the importer names no one.
const clean = [
  { grade: "A", quantityKg: 1000, defectRate: 3, receiverId: "it-mill" },
  { grade: "A", quantityKg: 600, defectRate: 1, gsm: 180, receiverId: "it-maker" },
  { grade: "B", quantityKg: 560, defectRate: 1.5, gsm: 182, receiverId: "it-import" },
  { grade: "B", quantityKg: 555, defectRate: 1, gsm: 181 },
];

before(async () => {
  await resetDatabase();
  [farmer, mill, maker, importer] = await Promise.all([
    createActor("it-farmer", "farmer", { verified: true }), createActor("it-mill", "mill", { verified: true }),
    createActor("it-maker", "manufacturer", { verified: true }), createActor("it-import", "importer", { verified: true })]);
});
after(disconnect);

async function fullChain(batchId, rows = clean) {
  await recordEntry({ batchId, actor: farmer, body: rows[0], isNewBatch: true });
  const actors = [mill, maker, importer];
  let last;
  for (let i = 1; i < rows.length; i++) last = await recordEntry({ batchId, actor: actors[i - 1], body: rows[i] });
  return last;
}

test("ATC-16 farmer registers a lot: batch created with a signed genesis entry", async () => {
  const { batch, entry } = await recordEntry({ batchId: "IT-1", actor: farmer, body: clean[0], isNewBatch: true });
  assert.equal(batch.nextStage, 1);
  assert.equal(entry.seq, 0);
  assert.equal(entry.prevHash, "0".repeat(64));
  assert.ok(entry.signature.length > 40);
});

test("ATC-17 only the role of the next stage can record an entry (SEC-3)", async () => {
  await assert.rejects(recordEntry({ batchId: "IT-1", actor: maker, body: clean[2] }), (e) => e instanceof AppError && e.status === 403);
  await assert.rejects(recordEntry({ batchId: "IT-NEW", actor: mill, body: clean[0], isNewBatch: true }), (e) => e.status === 403);
});

test("ATC-18 a failed check blocks the batch and no later stage can record", async () => {
  await recordEntry({ batchId: "IT-2", actor: farmer, body: clean[0], isNewBatch: true });
  await recordEntry({ batchId: "IT-2", actor: mill, body: clean[1] });
  const { batch, entry } = await recordEntry({ batchId: "IT-2", actor: maker, body: { ...clean[2], gsm: 150 } });
  assert.equal(entry.passed, false);
  assert.equal(batch.status, "blocked");
  await assert.rejects(recordEntry({ batchId: "IT-2", actor: importer, body: clean[3] }), /blocked/);
  assert.equal((await certificateFor("IT-2")).status, "not_recommended");
});

test("ATC-19 clean four-stage chain is certified Cleared for payment", async () => {
  await fullChain("IT-3");
  const cert = await certificateFor("IT-3");
  assert.equal(cert.batch.status, "complete");
  assert.equal(cert.chain.valid, true);
  assert.equal(cert.status, "cleared");
  assert.match(cert.certificate.certificateNo, /^[0-9A-F]{4}(-[0-9A-F]{4}){3}$/);
});

test("ATC-20 database tampering is detected, certificate revoked, chain frozen (ER-6)", async () => {
  await recordEntry({ batchId: "IT-4", actor: farmer, body: clean[0], isNewBatch: true });
  await recordEntry({ batchId: "IT-4", actor: mill, body: clean[1] });
  await LedgerEntry.collection.updateOne({ batchId: "IT-4", seq: 0 }, { $set: { quantityKg: 1500 } });
  const v = await verifyBatch("IT-4");
  assert.equal(v.valid, false);
  assert.equal(v.brokenAt, 0);
  assert.equal((await certificateFor("IT-4")).status, "revoked"); // M9 FE-6: a broken chain revokes the certificate
  await assert.rejects(recordEntry({ batchId: "IT-4", actor: maker, body: clean[2] }), (e) => e.status === 409);
});

test("ATC-21 the Reliability Score is calculated from the ledger, kept on the profile and logged (AUD-2, M4 FE-1, FE-6)", async () => {
  const { Actor } = await import("../../lib/models.js");
  const { scoreEvents, currentPrior } = await import("../../lib/reliability.js");
  const { computeScore } = await import("../../lib/score.js");
  const { getSettings } = await import("../../lib/platform.js");
  const scores = await honestyScores(["it-maker", "it-farmer"]);
  // it-maker: IT-2 failed, IT-3 passed. it-farmer: 4 lots, all passed.
  assert.deepEqual([scores["it-maker"].total, scores["it-maker"].passed, scores["it-maker"].failed], [2, 1, 1]);
  const events = await scoreEvents(["it-maker"]);
  const expected = computeScore(events["it-maker"], { ...(await getSettings()).score, prior: await currentPrior() });
  assert.equal(scores["it-maker"].score, (await Actor.findOne({ actorId: "it-maker" }).lean()).score); // FE-1: on the profile
  assert.ok(Math.abs(scores["it-maker"].score - expected) <= 5); // the prior moves a little as other actors record
  assert.ok(scores["it-farmer"].score > scores["it-maker"].score);
  const logged = await LedgerEntry.find({ batchId: "SYSTEM", "event.type": "score_change", "event.subject": "it-maker" }).lean();
  assert.ok(logged.length >= 2); // FE-6: one entry per change
  assert.equal(logged.at(-1).event.to, scores["it-maker"].score);
});

test("ATC-22 invalid input is rejected before anything is written", async () => {
  await assert.rejects(recordEntry({ batchId: "IT-5", actor: farmer, body: { grade: "Z", quantityKg: 10, defectRate: 1 }, isNewBatch: true }), /Grade/);
  await assert.rejects(recordEntry({ batchId: "IT-5", actor: farmer, body: { grade: "A", quantityKg: -5, defectRate: 1 }, isNewBatch: true }), /Quantity/);
  assert.equal(await LedgerEntry.countDocuments({ batchId: "IT-5" }), 0);
});

test("ATC-23 two simultaneous writes cannot fork the chain (REL-3)", async () => {
  await recordEntry({ batchId: "IT-6", actor: farmer, body: clean[0], isNewBatch: true });
  const results = await Promise.allSettled([
    recordEntry({ batchId: "IT-6", actor: mill, body: clean[1] }),
    recordEntry({ batchId: "IT-6", actor: mill, body: clean[1] }),
  ]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(await LedgerEntry.countDocuments({ batchId: "IT-6", seq: 1 }), 1);
});

test("ATC-31 only the named receiver can record the next stage (FR10.1)", async () => {
  const otherMill = await createActor("it-mill-2", "mill", { verified: true });
  await recordEntry({ batchId: "IT-7", actor: farmer, body: clean[0], isNewBatch: true });
  await assert.rejects(recordEntry({ batchId: "IT-7", actor: otherMill, body: clean[1] }),
    (e) => e.status === 403 && /sent to it-mill/.test(e.message));
  const { entry } = await recordEntry({ batchId: "IT-7", actor: mill, body: clean[1] });
  assert.equal(entry.receiverId, "it-maker");
});

test("ATC-32 the receiver must be a registered actor of the next stage", async () => {
  await assert.rejects(recordEntry({ batchId: "IT-8", actor: farmer, body: { ...clean[0], receiverId: undefined }, isNewBatch: true }), /Choose the textile mill/);
  await assert.rejects(recordEntry({ batchId: "IT-8", actor: farmer, body: { ...clean[0], receiverId: "it-maker" }, isNewBatch: true }), /not a registered textile mill/);
  await assert.rejects(recordEntry({ batchId: "IT-8", actor: farmer, body: { ...clean[0], receiverId: "nobody" }, isNewBatch: true }), /not a registered/);
  assert.equal(await LedgerEntry.countDocuments({ batchId: "IT-8" }), 0);
});

test("ATC-33 changing the stored receiver in the database breaks the chain", async () => {
  await recordEntry({ batchId: "IT-9", actor: farmer, body: clean[0], isNewBatch: true });
  await LedgerEntry.collection.updateOne({ batchId: "IT-9", seq: 0 }, { $set: { receiverId: "it-mill-2" } });
  const v = await verifyBatch("IT-9");
  assert.equal(v.valid, false);
  assert.equal(v.brokenAt, 0);
});
