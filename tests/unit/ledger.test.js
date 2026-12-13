// Unit tests: hash chain and digital signatures (Module 1, FR9.7, FR12.2, SEC-4, SEC-5).
import { test } from "node:test";
import assert from "node:assert/strict";
process.env.LEDGER_KEY ||= "unit-test-ledger-key";
const { canonical, computeHash, verifyChain, failureReason, GENESIS_HASH } = await import("../../lib/ledger.js");
const { generateActorKeys, signHash, verifySignature } = await import("../../lib/signing.js");

const keys = Object.fromEntries(["farmer1", "mill1", "maker1", "import1", "intruder"].map((id) => [id, generateActorKeys()]));
const pub = Object.fromEntries(Object.entries(keys).map(([id, k]) => [id, k.publicKey]));
const seal = (e) => { e.hash = computeHash(e); e.signature = signHash(e.hash, keys[e.actorId].encryptedPrivateKey); return e; };

function buildChain() {
  const rows = [
    ["farmer1", { grade: "A", quantityKg: 1000, defectRate: 3, gsm: null, receiverId: "mill1" }],
    ["mill1", { grade: "A", quantityKg: 600, defectRate: 1, gsm: 180, receiverId: "maker1" }],
    ["maker1", { grade: "B", quantityKg: 560, defectRate: 1.5, gsm: 182, receiverId: "import1" }],
    ["import1", { grade: "B", quantityKg: 555, defectRate: 1, gsm: 181, receiverId: null }],
  ];
  const chain = [];
  rows.forEach(([actorId, r], i) => chain.push(seal({
    batchId: "TC-TEST", seq: i, stage: i, actorId, ...r, passed: true,
    timestamp: new Date(Date.UTC(2026, 11, i + 1)).toISOString(), prevHash: i ? chain[i - 1].hash : GENESIS_HASH,
  })));
  return chain;
}

test("ATC-01 entry signed with the actor's key verifies", () => {
  const e = buildChain()[0];
  assert.equal(verifySignature(e.hash, e.signature, pub.farmer1), true);
});

test("ATC-02 private key is encrypted at rest and unusable without LEDGER_KEY", () => {
  const k = keys.farmer1;
  assert.ok(!k.encryptedPrivateKey.includes("PRIVATE KEY"), "PEM must not be stored in clear text");
  const saved = process.env.LEDGER_KEY;
  process.env.LEDGER_KEY = "wrong-key";
  assert.throws(() => signHash("00".repeat(32), k.encryptedPrivateKey));
  process.env.LEDGER_KEY = saved;
});

test("ATC-03 untouched four-stage chain verifies as intact", () => {
  const v = verifyChain(buildChain(), pub);
  assert.equal(v.valid, true);
  assert.equal(v.brokenAt, null);
});

test("ATC-04 editing a stored value is detected at that entry", () => {
  const c = buildChain(); c[1].quantityKg = 900;
  const v = verifyChain(c, pub);
  assert.equal(v.brokenAt, 1);
  assert.equal(v.results[1].hashOk, false);
  assert.match(failureReason(v.results[1]), /hash no longer matches/);
});

test("ATC-05 editing a value and recomputing its hash is still detected", () => {
  const c = buildChain(); c[1].quantityKg = 900; c[1].hash = computeHash(c[1]);
  const v = verifyChain(c, pub);
  assert.equal(v.brokenAt, 1);
  assert.equal(v.results[1].sigOk, false);
  assert.equal(v.results[2].linkOk, false);
});

test("ATC-06 deleting an entry breaks the chain", () => {
  const c = buildChain(); c.splice(1, 1);
  assert.equal(verifyChain(c, pub).valid, false);
});

test("ATC-07 re-signing an entry with another actor's key is detected", () => {
  const c = buildChain(); c[2].signature = signHash(c[2].hash, keys.intruder.encryptedPrivateKey);
  const v = verifyChain(c, pub);
  assert.equal(v.brokenAt, 2);
  assert.equal(v.results[2].sigOk, false);
});

test("ATC-08 integrity check of a 50-entry chain takes under 1 second (PER-5)", () => {
  const big = [];
  for (let i = 0; i < 50; i++) big.push(seal({ batchId: "TC-BIG", seq: i, stage: 0, actorId: "farmer1", grade: "A", quantityKg: 100, defectRate: 1, gsm: null,
    passed: true, timestamp: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString(), prevHash: i ? big[i - 1].hash : GENESIS_HASH }));
  const t0 = performance.now();
  assert.equal(verifyChain(big, pub).valid, true);
  assert.ok(performance.now() - t0 < 1000);
});

test("ATC-29 redirecting a batch to another receiver is detected (FR10.1)", () => {
  const c = buildChain(); c[0].receiverId = "mill2";
  const v = verifyChain(c, pub);
  assert.equal(v.brokenAt, 0);
  assert.equal(v.results[0].hashOk, false);
});

test("ATC-30 entries that name no receiver hash exactly as before receivers were added", () => {
  const e = buildChain()[3]; // the importer sends to no one
  assert.equal(e.receiverId, null);
  assert.equal(canonical(e), JSON.stringify([e.batchId, e.seq, e.stage, e.actorId, e.gsm, e.grade,
    e.quantityKg, e.defectRate, e.passed, e.timestamp, e.prevHash]));
});

test("ATC-35 dispute events join the same signed chain, and editing one is detected (M9 FE-4)", () => {
  const c = buildChain();
  const last = c.at(-1);
  c.push(seal({ batchId: "TC-TEST", seq: 4, actorId: "import1", timestamp: "2026-12-10T00:00:00.000Z", prevHash: last.hash,
    event: { type: "dispute_filed", disputeId: "D-TEST1", against: "maker1", reason: "GSM measured 160", evidenceHash: "ab".repeat(32) } }));
  assert.equal(verifyChain(c, pub).valid, true);
  // the same event with its keys in another order hashes identically
  const reordered = { ...c[4], event: { evidenceHash: "ab".repeat(32), reason: "GSM measured 160", against: "maker1", disputeId: "D-TEST1", type: "dispute_filed" } };
  assert.equal(computeHash(reordered), c[4].hash);
  c[4].event.reason = "GSM measured 180";
  const v = verifyChain(c, pub);
  assert.equal(v.brokenAt, 4);
  assert.equal(v.results[4].hashOk, false);
});
