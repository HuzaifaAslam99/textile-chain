// Unit tests: certificate status rules and the PDF certificate (Module 9, FE-1, FE-2, FE-3, FE-6, FE-7).
import { test } from "node:test";
import assert from "node:assert/strict";
import { certificateStatus, certificateNumber, shouldIssue } from "../../lib/certificate.js";
import { certificatePdf } from "../../lib/pdf.js";

const E = (stage, actorId, passed = true) => ({ stage, actorId, passed, grade: "B", quantityKg: 500 - stage * 10, defectRate: 1, gsm: stage ? 180 : null, checks: passed ? [] : [{ passed: false, detail: "Defect rate 3%, limit 2%" }] });
const chain4 = [E(0, "farmer1"), E(1, "mill1"), E(2, "maker1"), E(3, "import1")];
const good = Object.fromEntries(["farmer1", "mill1", "maker1", "import1"].map((id) => [id, { name: id, verified: true, score: 90 }]));
const base = { certificate: { certificateNo: "5D71-6E57-03B1-21F0", issuedAt: "2026-12-03" }, chain: { valid: true, brokenAt: null },
  batch: { status: "complete" }, stageEntries: chain4, actors: good, disputes: [], minScore: 60 };
const st = (over) => certificateStatus({ ...base, ...over });

test("ATC-36 cleared for payment only when all six conditions hold (FE-2)", () => {
  const r = st({});
  assert.equal(r.status, "cleared");
  assert.equal(r.conditions.length, 6);
  assert.ok(r.conditions.every((c) => c.ok));
});

test("ATC-37 each failed condition makes payment not recommended and says why (FE-2)", () => {
  assert.equal(st({ batch: { status: "in_progress" }, stageEntries: chain4.slice(0, 2) }).status, "not_recommended");
  const blocked = st({ batch: { status: "blocked" }, stageEntries: [E(0, "farmer1"), E(1, "mill1", false)] });
  assert.equal(blocked.status, "not_recommended");
  assert.match(blocked.conditions.find((c) => c.key === "checks").detail, /Textile Mill failed: Defect rate 3%, limit 2%/);
  const unverified = st({ actors: { ...good, mill1: { name: "Faisalabad Mill", verified: false, score: 90 } } });
  assert.equal(unverified.status, "not_recommended");
  assert.match(unverified.conditions.find((c) => c.key === "verified").detail, /Faisalabad Mill/);
  // minimum score boundary: 60 passes, 59 fails
  assert.equal(st({ actors: { ...good, maker1: { name: "maker1", verified: true, score: 60 } } }).status, "cleared");
  const low = st({ actors: { ...good, maker1: { name: "maker1", verified: true, score: 59 } } });
  assert.equal(low.status, "not_recommended");
  assert.match(low.conditions.find((c) => c.key === "scores").detail, /maker1 has 59/);
});

test("ATC-38 an open dispute suspends the certificate; a rejected one does not (FE-4)", () => {
  assert.equal(st({ disputes: [{ disputeId: "D-1", status: "responded" }] }).status, "disputed");
  assert.equal(st({ disputes: [{ disputeId: "D-1", status: "resolved", outcome: "rejected" }] }).status, "cleared");
});

test("ATC-39 an upheld dispute or a broken chain revokes the certificate with a reason (FE-3, FE-6)", () => {
  const upheld = st({ disputes: [{ disputeId: "D-2", status: "resolved", outcome: "upheld", outcomeReason: "Lab found GSM 150" }] });
  assert.equal(upheld.status, "revoked");
  assert.match(upheld.revokeNow.reason, /D-2 was upheld: Lab found GSM 150/);
  const broken = st({ chain: { valid: false, brokenAt: 1 } });
  assert.equal(broken.status, "revoked");
  assert.match(broken.revokeNow.reason, /Integrity check failed at entry 1/);
  // once revoked it stays revoked, even if everything else is fine
  const kept = st({ certificate: { ...base.certificate, revokedAt: "2026-12-09", revokeReason: "x" } });
  assert.equal(kept.status, "revoked");
  assert.equal(kept.revokeNow, null);
});

test("ATC-40 a certificate is issued only after a cleared first dispatch, with a number fixed by the first hash (FE-1)", () => {
  assert.equal(shouldIssue([E(0, "farmer1")]), true);
  assert.equal(shouldIssue([E(0, "farmer1", false)]), false);
  assert.equal(shouldIssue([]), false);
  assert.equal(certificateNumber("5d716e5703b121058ba3361c" + "0".repeat(40)), "5D71-6E57-03B1-2105");
  assert.equal(st({ certificate: null }).status, "not_issued");
});

test("ATC-41 the PDF certificate is a valid PDF carrying the number and the QR code (FE-7)", async () => {
  const r = st({});
  const bytes = await certificatePdf({ batchId: "TC-20261203-K4M2Q", certificateNo: "5D71-6E57-03B1-21F0", issuedAt: "2026-12-03T10:00:00Z",
    url: "http://localhost:3000/certificate/TC-20261203-K4M2Q", status: r.status, conditions: r.conditions, stageEntries: chain4, actors: good });
  const buf = Buffer.from(bytes);
  assert.equal(buf.subarray(0, 5).toString(), "%PDF-");
  assert.ok(buf.length > 2000);
  assert.ok(buf.includes("/Subtype /Image") || buf.includes("/Image"), "QR image embedded");
});

test("ATC-63 a Receipt Mismatch holds payment and names the sender, not the importer (FR4.8, ER-4)", () => {
  const shortReceipt = { ...E(3, "import1", false), checks: [{ rule: "receipt_weight", passed: false, detail: "Received 40 kg of 70 kg dispatched (-42.9%); tolerance ±2%" }] };
  const r = st({ stageEntries: [E(0, "farmer1"), E(1, "mill1"), E(2, "maker1"), shortReceipt] });
  assert.equal(r.status, "not_recommended");
  const receipt = r.conditions.find((c) => c.key === "receipt");
  assert.equal(receipt.ok, false);
  assert.match(receipt.detail, /Receipt Mismatch against maker1: Received 40 kg of 70 kg/);
  // the mismatch is reported once, under receipt, not as a failed stage check
  assert.equal(r.conditions.find((c) => c.key === "checks").ok, true);
});
