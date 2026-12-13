// Unit tests: the dispute workflow (Module 9, FE-4 and FE-5).
import { test } from "node:test";
import assert from "node:assert/strict";
import { applyAction, effectiveStatus, validateFiling, DisputeError } from "../../lib/disputes.js";

const chainActors = ["farmer1", "mill1", "maker1", "import1"];
const importer = { actorId: "import1", role: "importer" }, maker = { actorId: "maker1", role: "manufacturer" };
const outsider = { actorId: "mill2", role: "mill" }, admin = { actorId: "admin1", role: "admin" };
const ev = { hash: "ab".repeat(32), fileName: "photo.jpg" };
const filedAt = "2026-12-01T00:00:00.000Z";
const day = (n) => new Date(Date.parse(filedAt) + n * 86400000);
const open = { disputeId: "D-1", filedBy: "import1", against: "maker1", status: "open", filedAt };
const rejects = (fn, re, status) => assert.throws(fn, (e) => e instanceof DisputeError && re.test(e.message) && (!status || e.status === status));

test("ATC-42 only an actor in the chain can file, against another actor in the chain, with evidence (FE-4)", () => {
  const ok = validateFiling({ chainActors, actor: importer, against: "maker1", reason: "GSM measured 160", evidence: ev, activeDisputes: 0 });
  assert.equal(ok.event.type, "dispute_filed");
  assert.equal(ok.event.evidenceHash, ev.hash);
  rejects(() => validateFiling({ chainActors, actor: outsider, against: "maker1", reason: "x", evidence: ev, activeDisputes: 0 }), /Only an actor in this batch/, 403);
  rejects(() => validateFiling({ chainActors, actor: importer, against: "import1", reason: "x", evidence: ev, activeDisputes: 0 }), /another actor/);
  rejects(() => validateFiling({ chainActors, actor: importer, against: "maker1", reason: " ", evidence: ev, activeDisputes: 0 }), /Reason is required/);
  rejects(() => validateFiling({ chainActors, actor: importer, against: "maker1", reason: "x", evidence: null, activeDisputes: 0 }), /evidence/);
  rejects(() => validateFiling({ chainActors, actor: importer, against: "maker1", reason: "x", evidence: ev, activeDisputes: 1 }), /already has a dispute/);
});

test("ATC-43 the other party responds with its own evidence, then both agree an outcome (FE-4, FE-5)", () => {
  rejects(() => applyAction(open, "respond", importer, { statement: "x", evidence: ev }, day(1)), /Only the actor the dispute is against/, 403);
  const r = applyAction(open, "respond", maker, { statement: "Our test shows 181", evidence: ev }, day(1));
  assert.equal(r.set.status, "responded");
  assert.equal(r.event.type, "dispute_response");
  const responded = { ...open, ...r.set };
  const p = applyAction(responded, "propose", maker, { outcome: "upheld", reason: "We will replace the lot" }, day(2));
  const proposed = { ...responded, ...p.set };
  rejects(() => applyAction(proposed, "accept", maker, {}, day(2)), /other party has to accept/, 403);
  const a = applyAction(proposed, "accept", importer, {}, day(3));
  assert.deepEqual([a.set.status, a.set.outcome, a.set.resolvedBy], ["resolved", "upheld", "agreement"]);
  assert.equal(a.event.type, "dispute_resolved");
  rejects(() => applyAction({ ...proposed, ...a.set }, "propose", importer, { outcome: "rejected", reason: "x" }, day(4)), /already resolved/, 409);
});

test("ATC-44 a laboratory report decides a dispute (FE-5)", () => {
  const l = applyAction(open, "lab", importer, { labName: "PCSI Karachi", reportNo: "LR-2291", outcome: "upheld", evidence: ev }, day(5));
  assert.deepEqual([l.set.status, l.set.outcome, l.set.resolvedBy], ["resolved", "upheld", "laboratory"]);
  assert.equal(l.event.reportNo, "LR-2291");
  rejects(() => applyAction(open, "lab", importer, { labName: "PCSI", reportNo: "1", outcome: "maybe", evidence: ev }, day(5)), /upheld or rejected/);
});

test("ATC-45 after 14 days an unresolved dispute is escalated and only the administrator rules (FE-5)", () => {
  assert.equal(effectiveStatus(open, day(13.9), 14), "open");
  assert.equal(effectiveStatus(open, day(14), 14), "escalated");
  rejects(() => applyAction(open, "propose", importer, { outcome: "upheld", reason: "x" }, day(15), 14), /escalated/, 409);
  rejects(() => applyAction(open, "rule", importer, { outcome: "upheld", reason: "x" }, day(15), 14), /Only an administrator/, 403);
  rejects(() => applyAction(open, "rule", admin, { outcome: "upheld", reason: "x" }, day(3), 14), /only on escalated/, 409);
  const ruling = applyAction(open, "rule", admin, { outcome: "rejected", reason: "Evidence does not show a GSM change" }, day(15), 14);
  assert.deepEqual([ruling.set.outcome, ruling.set.resolvedBy], ["rejected", "administrator"]);
});
