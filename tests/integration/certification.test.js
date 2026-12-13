// Integration tests: Module 9 certification and disputes against the MongoDB test database.
// Run with: npm run test:integration
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { useTestDatabase, resetDatabase, createActor, disconnect } from "../helpers.js";

useTestDatabase();
process.env.DISPUTE_ESCALATION_DAYS = "14";
const { recordEntry, certificateFor, fileDispute, disputeAction, verifyActor, runIntegrityCheck, evidenceFor, honestyScores, verifyBatch } = await import("../../lib/services.js");
const { LedgerEntry, Certificate, Dispute } = await import("../../lib/models.js");

let farmer, mill, maker, importer, admin, otherMill;
const clean = [
  { grade: "A", quantityKg: 1000, defectRate: 3, receiverId: "c-mill" },
  { grade: "A", quantityKg: 600, defectRate: 1, gsm: 180, receiverId: "c-maker" },
  { grade: "B", quantityKg: 560, defectRate: 1.5, gsm: 182, receiverId: "c-import" },
  { grade: "B", quantityKg: 555, defectRate: 1, gsm: 181 },
];
async function fullChain(batchId) {
  await recordEntry({ batchId, actor: farmer, body: clean[0], isNewBatch: true });
  await recordEntry({ batchId, actor: mill, body: clean[1] });
  await recordEntry({ batchId, actor: maker, body: clean[2] });
  await recordEntry({ batchId, actor: importer, body: clean[3] });
}
const file = (text, name = "evidence.txt") => new File([text], name, { type: "text/plain" });

before(async () => {
  await resetDatabase();
  farmer = await createActor("c-farmer", "farmer", { verified: true });
  mill = await createActor("c-mill", "mill", { verified: true });
  maker = await createActor("c-maker", "manufacturer", { verified: true });
  importer = await createActor("c-import", "importer", { verified: false });
  otherMill = await createActor("c-mill-2", "mill", { verified: true });
  admin = await createActor("c-admin", "admin", { verified: true });
});
after(disconnect);

test("ATC-46 the first cleared dispatch issues the certificate with a fixed number; a blocked one does not (FE-1)", async () => {
  await recordEntry({ batchId: "C-1", actor: farmer, body: clean[0], isNewBatch: true });
  const first = await LedgerEntry.findOne({ batchId: "C-1", seq: 0 }).lean();
  const cert = await Certificate.findOne({ batchId: "C-1" }).lean();
  assert.equal(cert.certificateNo, first.hash.slice(0, 16).toUpperCase().match(/.{4}/g).join("-"));
  await recordEntry({ batchId: "C-2", actor: farmer, body: { ...clean[0], defectRate: 8 }, isNewBatch: true });
  assert.equal(await Certificate.countDocuments({ batchId: "C-2" }), 0);
  assert.equal((await certificateFor("C-2")).status, "not_issued");
});

test("ATC-47 verified-only trading: an unverified account cannot record or receive; once verified, the chain clears (FR9.6, FR10.1, FE-2)", async () => {
  // the farmer and mill are verified; the importer is not yet
  await recordEntry({ batchId: "C-3", actor: farmer, body: clean[0], isNewBatch: true });
  await recordEntry({ batchId: "C-3", actor: mill, body: clean[1] });
  // the manufacturer cannot send to an unverified importer ...
  await assert.rejects(recordEntry({ batchId: "C-3", actor: maker, body: clean[2] }), /c-import is not verified yet/);
  // ... and an unverified account cannot register or record anything
  await assert.rejects(recordEntry({ batchId: "C-3X", actor: importer, body: clean[3] }), (e) => e.status === 403 && /must be verified/.test(e.message));
  const { receiversFor } = await import("../../lib/services.js");
  assert.equal((await receiversFor(2)).some((r) => r.actorId === "c-import"), false); // not offered in Send to
  await assert.rejects(verifyActor(maker, "c-import"), (e) => e.status === 403);
  // approval needs the account's documents and details, sent for review (FR9.5, FR14.1)
  await assert.rejects(verifyActor(admin, "c-import"), (e) => e.status === 409);
  const { uploadDocument, saveDetails, submitForReview } = await import("../../lib/verification.js");
  const pdf = (name) => new File([new TextEncoder().encode(`%PDF-1.7 ${name}`)], `${name}.pdf`, { type: "application/pdf" });
  for (const kind of ["cnic_front", "cnic_back", "ntn"]) await uploadDocument(importer, kind, pdf(kind));
  await assert.rejects(verifyActor(admin, "c-import"), (e) => e.status === 409); // details still missing
  await saveDetails(importer, { based: "pakistan", businessName: "Rotterdam Textiles BV", ntn: "1234567-8", cnic: "35202-1234567-1", address: "Port Road 4, Karachi", mobile: "0300 1234567" });
  await assert.rejects(verifyActor(admin, "c-import"), (e) => e.status === 409); // complete, but not sent for review yet
  await submitForReview(importer);
  await verifyActor(admin, "c-import");
  // now it is offered, can receive, can record, and the certificate clears
  assert.equal((await receiversFor(2)).some((r) => r.actorId === "c-import"), true);
  await recordEntry({ batchId: "C-3", actor: maker, body: clean[2] });
  await recordEntry({ batchId: "C-3", actor: importer, body: clean[3] });
  const cert = await certificateFor("C-3");
  assert.equal(cert.status, "cleared");
  assert.equal(cert.conditions.find((c) => c.key === "verified").ok, true);
});

test("ATC-48 a dispute is signed into the chain; agreeing it is upheld revokes the certificate and lowers the score (FE-4, FE-5, FE-6)", async () => {
  await fullChain("C-4");
  const scoreBefore = (await honestyScores(["c-maker"]))["c-maker"].score;
  await assert.rejects(fileDispute({ batchId: "C-4", actor: otherMill, against: "c-maker", reason: "x", file: file("x") }), (e) => e.status === 403);
  const { disputeId } = await fileDispute({ batchId: "C-4", actor: importer, against: "c-maker", reason: "GSM measured 160, declared 182", file: file("lab photo") });
  const ev = await LedgerEntry.findOne({ batchId: "C-4", seq: 4 }).lean();
  assert.equal(ev.event.type, "dispute_filed");
  assert.equal(ev.actorId, "c-import");
  assert.equal((await verifyBatch("C-4")).valid, true);
  assert.equal((await certificateFor("C-4")).status, "disputed");
  await disputeAction({ disputeId, actor: maker, action: "respond", fields: { statement: "Our reading was 181" }, file: file("our test") });
  await disputeAction({ disputeId, actor: maker, action: "propose", fields: { outcome: "upheld", reason: "We will replace the fabric" } });
  await disputeAction({ disputeId, actor: importer, action: "accept", fields: {} });
  const c = await certificateFor("C-4");
  assert.equal(c.status, "revoked");
  assert.match(c.certificate.revokeReason, new RegExp(`${disputeId} was upheld`));
  assert.equal(await LedgerEntry.countDocuments({ batchId: "C-4", event: { $ne: null } }), 4); // filed, response, proposal, resolved
  assert.equal((await verifyBatch("C-4")).valid, true);
  assert.ok((await honestyScores(["c-maker"]))["c-maker"].score < scoreBefore);
});

test("ATC-49 after the escalation period only an administrator can rule, and a rejected dispute restores the status (FE-5)", async () => {
  await fullChain("C-5");
  const { disputeId } = await fileDispute({ batchId: "C-5", actor: importer, against: "c-mill", reason: "Yarn weight looks low", file: file("photo") });
  process.env.DISPUTE_ESCALATION_DAYS = "0";
  try {
    await assert.rejects(disputeAction({ disputeId, actor: importer, action: "propose", fields: { outcome: "upheld", reason: "x" } }), /escalated/);
    await assert.rejects(disputeAction({ disputeId, actor: importer, action: "rule", fields: { outcome: "upheld", reason: "x" } }), (e) => e.status === 403);
    await disputeAction({ disputeId, actor: admin, action: "rule", fields: { outcome: "rejected", reason: "Measurements are within tolerance" } });
  } finally { process.env.DISPUTE_ESCALATION_DAYS = "14"; }
  const d = await Dispute.findOne({ disputeId }).lean();
  assert.deepEqual([d.status, d.outcome, d.resolvedBy], ["resolved", "rejected", "administrator"]);
  assert.equal((await certificateFor("C-5")).status, "cleared");
});

test("ATC-50 the integrity run finds a tampered batch and revokes its certificate (M1 FE-7, M9 FE-3, FE-6)", async () => {
  await fullChain("C-6");
  await LedgerEntry.collection.updateOne({ batchId: "C-6", seq: 1 }, { $set: { quantityKg: 900 } });
  const r = await runIntegrityCheck();
  assert.ok(r.failed.some((f) => f.batchId === "C-6" && f.brokenAt === 1));
  assert.ok(r.batchFailures >= 1 && r.checked >= r.batchFailures); // batches counted without the platform ledger
  const c = await certificateFor("C-6");
  assert.equal(c.status, "revoked");
  assert.match(c.certificate.revokeReason, /Integrity check failed at entry 1/);
});

test("ATC-51 evidence is stored by its hash and only the parties and administrators can open it", async () => {
  await fullChain("C-7");
  await fileDispute({ batchId: "C-7", actor: importer, against: "c-maker", reason: "Wrong count", file: file("count sheet", "count.txt") });
  const d = await Dispute.findOne({ batchId: "C-7" }).lean();
  assert.match(d.evidence.hash, /^[0-9a-f]{64}$/);
  const ev = await evidenceFor(d.evidence.hash, { actorId: "c-maker", role: "manufacturer" });
  assert.equal(ev.fileName, "count.txt");
  assert.ok(await evidenceFor(d.evidence.hash, { actorId: "c-admin", role: "admin" }));
  await assert.rejects(evidenceFor(d.evidence.hash, { actorId: "c-mill-2", role: "mill" }), (e) => e.status === 403);
});

test("ATC-64 a short receipt raises a Receipt Mismatch against the manufacturer, not the importer (FR4.8, ER-4)", async () => {
  const before = await honestyScores(["c-maker", "c-import"]);
  await recordEntry({ batchId: "C-9", actor: farmer, body: clean[0], isNewBatch: true });
  await recordEntry({ batchId: "C-9", actor: mill, body: clean[1] });
  await recordEntry({ batchId: "C-9", actor: maker, body: clean[2] });
  const { batch, entry } = await recordEntry({ batchId: "C-9", actor: importer, body: { ...clean[3], quantityKg: 300 } });
  // the receipt is recorded as found, the batch is complete and nothing is blocked
  assert.equal(batch.status, "complete");
  assert.equal(entry.passed, true); // the importer's receipt has no checks of its own
  assert.equal(entry.mismatchAgainst, "c-maker");
  assert.match(entry.checks.find((c) => c.rule === "receipt_weight").detail, /Received 300 kg of 560 kg dispatched/);
  // the sender's score drops; the importer's honest receipt counts as passed
  const after = await honestyScores(["c-maker", "c-import"]);
  assert.equal(after["c-maker"].receiptMismatches, (before["c-maker"].receiptMismatches || 0) + 1);
  assert.equal(after["c-maker"].failed, before["c-maker"].failed + 1);
  assert.equal(after["c-import"].failed, before["c-import"].failed);
  assert.equal(after["c-import"].passed, before["c-import"].passed + 1);
  // payment is held, and the certificate names the sender
  const c = await certificateFor("C-9");
  assert.equal(c.status, "not_recommended");
  assert.match(c.conditions.find((x) => x.key === "receipt").detail, /Receipt Mismatch against c-maker/);
  assert.equal(c.chain.valid, true);
});
