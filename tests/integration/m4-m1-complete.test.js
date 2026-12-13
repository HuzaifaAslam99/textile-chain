// Integration tests: the Module 4 score engine on the ledger, corrections (FR10.3),
// received weight (FR7.4), administrator thresholds (FR14.5) and verification
// documents (FR9.5, FR14.1), against the MongoDB test database.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { useTestDatabase, resetDatabase, createActor, disconnect } from "../helpers.js";

useTestDatabase();
const { recordEntry, certificateFor, honestyScores, runIntegrityCheck } = await import("../../lib/services.js");
const { LedgerEntry, Actor, Batch } = await import("../../lib/models.js");
const { updateSettings, verifySystemChain, getSettings } = await import("../../lib/platform.js");
const { uploadDocument, saveDetails, submitForReview, withdrawFromReview, reviewVerification, documentFor, myVerification, verificationQueue, verifiedAccounts, rejectedAccounts } = await import("../../lib/verification.js");

let farmer, mill, maker, importer, importerAbroad, admin;
const pdf = (name) => new File([new TextEncoder().encode(`%PDF-1.7 ${name}`)], `${name}.pdf`, { type: "application/pdf" });

before(async () => {
  await resetDatabase();
  farmer = await createActor("m-farmer", "farmer", { verified: true });
  await createActor("m-farmer-2", "farmer", { verified: true }); // another farmer, who may not correct m-farmer's entry
  mill = await createActor("m-mill", "mill", { verified: true });
  maker = await createActor("m-maker", "manufacturer", { verified: true });
  importer = await createActor("m-import", "importer", { verified: false });
  importerAbroad = await createActor("m-import-de", "importer", { verified: false });
  admin = await createActor("m-admin", "admin", { verified: true });
});
after(disconnect);

test("ATC-71 a blocked lot is corrected by its farmer, checked again and sent on; the blocked entry stays and counts (FR10.3)", async () => {
  const { entry: blocked } = await recordEntry({ batchId: "M-1", actor: farmer, body: { grade: "A", quantityKg: 1000, defectRate: 8, receiverId: "m-mill" }, isNewBatch: true });
  assert.equal(blocked.passed, false);
  assert.equal((await Batch.findOne({ batchId: "M-1" }).lean()).status, "blocked");
  const before = (await honestyScores(["m-farmer"]))["m-farmer"];
  // nobody else may correct it, and a normal entry is refused while blocked
  await assert.rejects(recordEntry({ batchId: "M-1", actor: mill, body: { grade: "A", quantityKg: 600, defectRate: 1, gsm: 180, receiverId: "m-maker" } }), /blocked/);
  await assert.rejects(recordEntry({ batchId: "M-1", actor: { actorId: "m-farmer-2", role: "farmer" }, body: { grade: "A", quantityKg: 1000, defectRate: 4, receiverId: "m-mill", correctionOf: 0 } }), (e) => e.status === 409);
  const { entry: fixed, batch } = await recordEntry({ batchId: "M-1", actor: farmer, body: { grade: "A", quantityKg: 1000, defectRate: 4, receiverId: "m-mill", correctionOf: 0 } });
  assert.equal(fixed.correctionOf, 0);
  assert.equal(fixed.passed, true);
  assert.equal(batch.status, "in_progress");
  assert.equal(batch.nextStage, 1);
  // both entries stay in the signed chain, and the blocked one still counts
  assert.equal(await LedgerEntry.countDocuments({ batchId: "M-1", event: null }), 2);
  const afterFix = (await honestyScores(["m-farmer"]))["m-farmer"];
  assert.equal(afterFix.total, before.total + 1);
  assert.equal(afterFix.failed, before.failed);
  const c = await certificateFor("M-1");
  assert.equal(c.chain.valid, true);
  assert.ok(c.certificate.certificateNo); // issued from the corrected entry
  assert.match(c.conditions.find((x) => x.key === "checks").detail, /Farm entry 0 was blocked and corrected in entry 1/);
  // the farmer's dashboard counts the corrected lot once, as sent, not as a second lot or as blocked
  const { dashboardData } = await import("../../lib/views.js");
  const d = await dashboardData(farmer);
  assert.equal(d.rows.filter((r) => r.batchId === "M-1").length, 1);
  assert.equal(d.rows.find((r) => r.batchId === "M-1").correctionOf, 0);
  assert.equal(d.counts.blockedHere, 0);
  assert.equal(d.notSentKg, 0);
  // the mill now records against the corrected entry
  const { entry: m } = await recordEntry({ batchId: "M-1", actor: mill, body: { grade: "A", quantityKg: 600, defectRate: 1, gsm: 180, receiverId: "m-maker" } });
  assert.equal(m.passed, true);
});

test("ATC-72 the mill records less than the farmer declared: a Receipt Mismatch against the farmer, not a block on the mill (FR7.4)", async () => {
  await recordEntry({ batchId: "M-2", actor: farmer, body: { grade: "A", quantityKg: 1000, defectRate: 3, receiverId: "m-mill" }, isNewBatch: true });
  const before = (await honestyScores(["m-farmer", "m-mill"]));
  const { entry, batch } = await recordEntry({ batchId: "M-2", actor: mill, body: { grade: "A", receivedKg: 800, quantityKg: 480, defectRate: 1, gsm: 180, receiverId: "m-maker" } });
  assert.equal(entry.passed, true);                 // yield 480 / 800 = 0.60, measured from what arrived
  assert.equal(entry.mismatchAgainst, "m-farmer");
  assert.equal(entry.receivedKg, 800);
  assert.equal(batch.status, "in_progress");
  const after = await honestyScores(["m-farmer", "m-mill"]);
  assert.equal(after["m-farmer"].receiptMismatches, before["m-farmer"].receiptMismatches + 1);
  assert.equal(after["m-mill"].failed, before["m-mill"].failed);
  const c = await certificateFor("M-2");
  assert.match(c.conditions.find((x) => x.key === "receipt").detail, /Receipt Mismatch against m-farmer: Received 800 kg of 1000 kg/);
  assert.equal(c.chain.valid, true); // the received weight is part of the signed entry
});

test("ATC-73 every score change is a signed platform-ledger entry; the integrity run checks that ledger too (M4 FE-1, FE-6)", async () => {
  const changes = await LedgerEntry.find({ batchId: "SYSTEM", "event.type": "score_change" }).sort({ seq: 1 }).lean();
  assert.ok(changes.length >= 4);
  const farmerChanges = changes.filter((c) => c.event.subject === "m-farmer");
  assert.equal(farmerChanges[0].event.from, null);
  assert.equal(farmerChanges.at(-1).event.to, (await Actor.findOne({ actorId: "m-farmer" }).lean()).score);
  assert.ok(farmerChanges.some((c) => c.event.cause === "mismatch" && /Receipt Mismatch raised by m-mill/.test(c.event.reason)));
  assert.ok(farmerChanges.every((c) => c.actorId === "platform" && c.signature));
  assert.equal((await verifySystemChain()).valid, true);
  // editing a recorded score change breaks the platform ledger, and the integrity run reports it
  const target = farmerChanges[0];
  await LedgerEntry.updateOne({ _id: target._id }, { $set: { "event.to": 99 } });
  const run = await runIntegrityCheck();
  assert.ok(run.failed.some((f) => f.batchId === "SYSTEM" && f.brokenAt === target.seq));
  assert.equal(run.platformValid, false); // reported apart from the batches
  assert.ok(run.platformEntries > 0);
  await LedgerEntry.updateOne({ _id: target._id }, { $set: { "event.to": target.event.to } });
  assert.equal((await verifySystemChain()).valid, true);
});

test("ATC-74 the administrator changes a threshold with a reason; it is on the ledger and applies to new entries only (FR14.5)", async () => {
  await assert.rejects(updateSettings(farmer, { "defectThreshold.0": "6" }, "x"), (e) => e.status === 403);
  await assert.rejects(updateSettings(admin, { "defectThreshold.0": "6" }, " "), /reason/);
  await assert.rejects(updateSettings(admin, { "defectThreshold.0": "-3" }, "test"), /between/);
  const old = await LedgerEntry.findOne({ batchId: "M-2", seq: 0 }).lean();
  const r = await updateSettings(admin, { "defectThreshold.0": "6" }, "Revised trash limit for the trial season");
  assert.deepEqual(r.changes.map((c) => [c.key, c.from, c.to]), [["defectThreshold.0", 5, 6]]);
  const logged = await LedgerEntry.findOne({ batchId: "SYSTEM", seq: r.seq }).lean();
  assert.equal(logged.actorId, "m-admin");
  assert.equal(logged.event.reason, "Revised trash limit for the trial season");
  assert.equal((await getSettings()).defectThreshold[0], 6);
  // a 5.5% lot now passes; the earlier entry keeps the limit it was judged against
  const { entry } = await recordEntry({ batchId: "M-3", actor: farmer, body: { grade: "A", quantityKg: 900, defectRate: 5.5, receiverId: "m-mill" }, isNewBatch: true });
  assert.equal(entry.passed, true);
  assert.match(entry.checks[0].detail, /limit 6%/);
  assert.match((await LedgerEntry.findOne({ _id: old._id }).lean()).checks[0].detail, /limit 5%/);
  await updateSettings(admin, { "defectThreshold.0": "5" }, "Back to the default after the test");
});

test("ATC-75 verification: CNIC front and back, NTN and typed details; owner and administrator only; approve needs every check; reject needs a reason (FR9.5, FR9.6, FR14.1)", async () => {
  const details = { based: "pakistan", businessName: "Hamburg Imports GmbH", ntn: "12345678", cnic: "3520212345671", address: "Office 3, Blue Area, Islamabad", mobile: "03001234567" };
  const all = ["name_matches", "cnic_matches", "fbr_name", "fbr_active"];
  await assert.rejects(uploadDocument(importer, "cnic_front", new File([new TextEncoder().encode("MZ not a pdf")], "id.pdf")), /JPG, PNG, WebP or PDF/);
  await assert.rejects(uploadDocument(importer, "land_record", pdf("fard")), /does not upload/);
  await assert.rejects(saveDetails(importer, { ...details, cnic: "123" }), /13 digits/);
  await assert.rejects(submitForReview(importer), (e) => e.status === 409 && /your details/.test(e.message) && /CNIC, front/.test(e.message));
  const up = await uploadDocument(importer, "cnic_front", pdf("cnic-front-import"));
  assert.equal(up.status, "unverified"); // back side, NTN and details still missing
  await uploadDocument(importer, "cnic_back", pdf("cnic-back-import"));
  const docsIn = await uploadDocument(importer, "ntn", pdf("ntn-import"));
  assert.equal(docsIn.status, "unverified"); // details still missing
  const early = await verificationQueue();
  assert.equal(early.pending.some((a) => a.actorId === "m-import"), false); // not shown to the administrator yet
  assert.ok(early.notReady.incomplete >= 1);
  await assert.rejects(reviewVerification(admin, "m-import", { decision: "approve", checks: all }), (e) => e.status === 409);
  const saved = await saveDetails(importer, details);
  assert.equal(saved.status, "unverified"); // saving never sends the account for review
  assert.equal(saved.details.ntn, "1234567-8");
  assert.equal((await verificationQueue()).pending.some((a) => a.actorId === "m-import"), false);
  assert.equal((await submitForReview(importer)).status, "pending");
  // frozen while waiting for review; withdrawing unlocks it and takes it off the list
  await assert.rejects(saveDetails(importer, details), (e) => e.status === 409 && /Withdraw/.test(e.message));
  await assert.rejects(uploadDocument(importer, "ntn", pdf("swapped")), (e) => e.status === 409);
  await withdrawFromReview(importer);
  assert.equal((await verificationQueue()).pending.some((a) => a.actorId === "m-import"), false);
  await assert.rejects(reviewVerification(admin, "m-import", { decision: "approve", checks: all }), (e) => e.status === 409);
  await saveDetails(importer, details);
  await submitForReview(importer);
  const queued = (await verificationQueue()).pending.find((a) => a.actorId === "m-import");
  assert.equal(queued.details.cnic, "35202-1234567-1");
  assert.deepEqual(queued.checklist.map((c) => c.key), all);
  const hash = docsIn.documents.find((d) => d.kind === "cnic_front").hash;
  assert.ok(await documentFor(hash, importer));
  assert.ok(await documentFor(hash, admin));
  await assert.rejects(documentFor(hash, mill), (e) => e.status === 403);
  await assert.rejects(reviewVerification(mill, "m-import", { decision: "approve", checks: all }), (e) => e.status === 403);
  await assert.rejects(reviewVerification(admin, "m-import", { decision: "approve", checks: all.slice(0, 3) }), /Active Taxpayers List/);
  await assert.rejects(reviewVerification(admin, "m-import", { decision: "reject", reason: "" }), /reason/);
  await reviewVerification(admin, "m-import", { decision: "reject", reason: "The NTN certificate is for a different company" });
  const rejected = await myVerification(importer);
  assert.equal(rejected.status, "rejected");
  assert.equal(rejected.rejectReason, "The NTN certificate is for a different company");
  const listed = (await rejectedAccounts()).recent.find((r) => r.actorId === "m-import");
  assert.equal(listed.reason, "The NTN certificate is for a different company");
  assert.equal(listed.reviewedBy, "m-admin");
  assert.equal(listed.now, "rejected");
  assert.equal(rejected.details.businessName, "Hamburg Imports GmbH");
  await uploadDocument(importer, "ntn", pdf("ntn-import-corrected"));
  assert.equal((await myVerification(importer)).status, "rejected"); // corrected, but not sent yet
  await submitForReview(importer);
  assert.equal((await myVerification(importer)).status, "pending");
  // the rejection stays on record, now marked as sent again; the review card shows it
  const log = await rejectedAccounts();
  assert.equal(log.recent.find((r) => r.actorId === "m-import").now, "pending");
  assert.ok(log.total >= 1);
  const card = (await verificationQueue()).pending.find((a) => a.actorId === "m-import");
  assert.equal(card.earlierRejections[0].reason, "The NTN certificate is for a different company");
  await reviewVerification(admin, "m-import", { decision: "approve", checks: all });
  const a = await Actor.findOne({ actorId: "m-import" }).lean();
  assert.equal(a.verified, true);
  assert.equal(a.verificationStatus, "verified");
  assert.deepEqual(a.verificationChecks, all);
  assert.equal(a.reviewedBy, "m-admin");
  assert.deepEqual(a.reviewHistory.map((h) => h.decision), ["reject", "approve"]);
  assert.equal((await rejectedAccounts()).recent.find((r) => r.actorId === "m-import").now, "verified");
  await assert.rejects(uploadDocument(importer, "cnic_front", pdf("again")), (e) => e.status === 409); // locked once verified
  await assert.rejects(saveDetails(importer, details), (e) => e.status === 409);
});

test("ATC-78 a foreign importer is verified from its passport and company registration, without CNIC or NTN (FR9.5, FR14.1)", async () => {
  const all = ["name_matches", "company_matches", "company_registered"];
  await uploadDocument(importerAbroad, "passport", pdf("passport-de"));
  await uploadDocument(importerAbroad, "company_registration", pdf("handelsregister"));
  const saved = await saveDetails(importerAbroad, { based: "abroad", businessName: "Hamburg Textil Import GmbH", country: "Germany", registrationNumber: "HRB 123456",
    address: "Hafenstrasse 4, 20457 Hamburg", legalName: "Anna Schmidt", phone: "+49 40 1234567" });
  assert.equal(saved.status, "unverified");
  await submitForReview(importerAbroad);
  const mine = await myVerification(importerAbroad);
  assert.equal(mine.based, "abroad");
  assert.deepEqual(mine.required, ["passport", "company_registration"]);
  const queued = (await verificationQueue()).pending.find((a) => a.actorId === "m-import-de");
  assert.deepEqual(queued.checklist.map((c) => c.key), all);
  await assert.rejects(reviewVerification(admin, "m-import-de", { decision: "approve", checks: ["name_matches", "cnic_matches", "fbr_name", "fbr_active"] }), /Confirm every check/);
  await reviewVerification(admin, "m-import-de", { decision: "approve", checks: all });
  const a = await Actor.findOne({ actorId: "m-import-de" }).lean();
  assert.equal(a.verified, true);
  assert.deepEqual(a.verificationChecks, all);
  // listed among the verified accounts, with the country but without identity numbers
  const verified = await verifiedAccounts();
  const row = verified.recent.find((r) => r.actorId === "m-import-de");
  assert.equal(row.registeredIn, "Germany");
  assert.equal(row.reviewedBy, "m-admin");
  assert.equal(JSON.stringify(row).includes("HRB"), false);
  assert.ok(verified.byRole.importer >= 1 && verified.total >= verified.recent.length);
});
