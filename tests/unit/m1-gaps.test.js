// Unit tests: admin thresholds (FR14.5), received weight (FR7.4), verification
// documents (FR9.5) and corrections of blocked entries (FR10.3).
import { test } from "node:test";
import assert from "node:assert/strict";
import { applyForm, withDefaults, DEFAULT_SETTINGS } from "../../lib/settings.js";
import { runChecks, outcome } from "../../lib/rules.js";
import { sniffType, documentProblem, requiredDocs, docsComplete, statusOf, validateDetails, readyForReview, CHECKLIST, maskCnic, ntnOwnerNote, basedOf, missingForReview } from "../../lib/documents.js";
import { correctionTarget, currentEntries, correctedPairs } from "../../lib/corrections.js";
import { certificateStatus, shouldIssue, firstClearedFarmEntry } from "../../lib/certificate.js";

const farm = { grade: "A", quantityKg: 1000, defectRate: 3, gsm: null };

test("ATC-67 thresholds: validated, recorded as from/to changes, and used by the checks (FR14.5)", () => {
  const { settings, changes, errors } = applyForm(DEFAULT_SETTINGS, { "defectThreshold.0": "6", "gsmTolerance": "4", "minScore": "60" });
  assert.deepEqual(errors, []);
  assert.deepEqual(changes.map((c) => [c.key, c.from, c.to]), [["defectThreshold.0", 5, 6], ["gsmTolerance", 0.05, 0.04]]);
  // 5.5% trash: blocked under the default 5%, passes under the new 6%
  assert.equal(runChecks(0, null, { ...farm, defectRate: 5.5 })[0].passed, false);
  assert.equal(runChecks(0, null, { ...farm, defectRate: 5.5 }, settings)[0].passed, true);
  assert.match(runChecks(0, null, { ...farm, defectRate: 5.5 }, settings)[0].detail, /limit 6%/);
  // invalid input is refused with a reason for each field
  const bad = applyForm(DEFAULT_SETTINGS, { "defectThreshold.1": "-1", "yieldRange.1.0": "0.95", "minScore": "abc" });
  assert.equal(bad.errors.length, 3);
  assert.ok(bad.errors.some((e) => /lowest yield must be below the highest/.test(e)));
  assert.deepEqual(applyForm(DEFAULT_SETTINGS, {}).changes, []);
  assert.equal(withDefaults({ minScore: 70 }).minScore, 70);
  assert.equal(withDefaults({ minScore: 70 }).defectThreshold[0], 5);
});

test("ATC-68 received weight: a shortfall is a Receipt Mismatch against the sender, and yield is measured from what arrived (FR7.4)", () => {
  // the farmer declared 1000 kg; 800 kg arrived; the mill made 480 kg (0.60 of what arrived)
  const checks = runChecks(1, farm, { grade: "A", quantityKg: 480, receivedKg: 800, defectRate: 1, gsm: 180 });
  assert.equal(checks.find((c) => c.rule === "receipt_weight").passed, false);
  assert.match(checks.find((c) => c.rule === "yield_ratio").detail, /Yield 0\.60 \(800 kg received to 480 kg\)/);
  assert.deepEqual(outcome(checks), { passed: true, mismatch: true }); // the mill is not blocked
  // within ±2% it matches; without a received weight, the declared weight is used
  assert.equal(outcome(runChecks(1, farm, { grade: "A", quantityKg: 600, receivedKg: 985, defectRate: 1, gsm: 180 })).mismatch, false);
  assert.equal(runChecks(1, farm, { grade: "A", quantityKg: 600, defectRate: 1, gsm: 180 }).some((c) => c.rule === "receipt_weight"), false);
  // the mill's own failure still blocks, with or without a mismatch
  assert.deepEqual(outcome(runChecks(1, farm, { grade: "A", quantityKg: 780, receivedKg: 800, defectRate: 1, gsm: 180 })), { passed: false, mismatch: true });
});

test("ATC-69 verification documents: type read from content, size limit, documents per role (FR9.5, FR9.6)", () => {
  const pdf = new TextEncoder().encode("%PDF-1.7 ...");
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
  const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
  const webp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
  const exe = new TextEncoder().encode("MZ fake.pdf");
  assert.deepEqual([pdf, png, jpg, webp, exe].map(sniffType), ["application/pdf", "image/png", "image/jpeg", "image/webp", null]);
  assert.deepEqual(requiredDocs("farmer"), ["cnic_front", "cnic_back", "land_record"]);
  assert.deepEqual(requiredDocs("mill"), ["cnic_front", "cnic_back", "ntn"]);
  assert.equal(documentProblem({ role: "farmer", kind: "cnic_front", size: pdf.length, bytes: pdf }), null);
  assert.match(documentProblem({ role: "farmer", kind: "ntn", size: pdf.length, bytes: pdf }), /does not upload/);
  assert.match(documentProblem({ role: "mill", kind: "cnic_back", size: 6 * 1024 * 1024, bytes: pdf }), /5 MB/);
  assert.match(documentProblem({ role: "mill", kind: "cnic_back", size: exe.length, bytes: exe }), /JPG, PNG, WebP or PDF/);
  assert.match(documentProblem({ role: "mill", kind: "cnic_front", size: 0, bytes: new Uint8Array() }), /empty/);
  assert.equal(docsComplete("farmer", [{ kind: "cnic_front" }, { kind: "land_record" }]), false); // back side missing
  assert.equal(docsComplete("farmer", [{ kind: "cnic_front" }, { kind: "cnic_back" }, { kind: "land_record" }]), true);
  assert.equal(statusOf({ verified: true }), "verified"); // accounts verified before documents existed
  assert.equal(statusOf({ verificationStatus: "rejected" }), "rejected");
});

test("ATC-70 corrections: only the latest blocked entry, by its author; a passing correction clears the block (FR10.3)", () => {
  const blocked = { seq: 0, stage: 0, actorId: "farmer1", passed: false, hash: "a".repeat(64), checks: [{ rule: "defect_rate", passed: false, detail: "Trash content 8%, limit 5%" }] };
  const batch = { status: "blocked", nextStage: 0 };
  assert.equal(correctionTarget(batch, [blocked], "farmer1"), blocked);
  assert.equal(correctionTarget(batch, [blocked], "farmer2"), null);              // someone else
  assert.equal(correctionTarget({ status: "in_progress", nextStage: 1 }, [blocked], "farmer1"), null);
  const fixed = { seq: 1, stage: 0, actorId: "farmer1", passed: true, correctionOf: 0, hash: "b".repeat(64), checks: [] };
  assert.deepEqual(currentEntries([blocked, fixed]), [fixed]);
  assert.deepEqual(correctedPairs([blocked, fixed]).map((p) => [p.blocked.seq, p.correction.seq]), [[0, 1]]);
  // the certificate is issued from the corrected farm entry, and the block no longer holds payment
  assert.equal(shouldIssue([blocked]), false);
  assert.equal(firstClearedFarmEntry([blocked, fixed]), fixed);
  const r = certificateStatus({ certificate: { certificateNo: "X" }, chain: { valid: true }, batch: { status: "in_progress" }, stageEntries: [blocked, fixed], actors: { farmer1: { verified: true, score: 80 } }, disputes: [], minScore: 60 });
  const checksCond = r.conditions.find((c) => c.key === "checks");
  assert.equal(checksCond.ok, true);
  assert.match(checksCond.detail, /Farm entry 0 was blocked and corrected in entry 1/);
});

test("ATC-76 verification details: validated and normalised; review needs documents, details and every check (FR9.5, FR14.1)", () => {
  const ok = validateDetails("manufacturer", { businessName: "Lahore Garments Ltd", ntn: "12345678", cnic: "3520212345671", address: "Plot 12, Sundar Estate, Lahore", mobile: "+92 300 1234567" });
  assert.deepEqual(ok.errors, []);
  assert.deepEqual([ok.details.ntn, ok.details.cnic, ok.details.mobile], ["1234567-8", "35202-1234567-1", "0300 1234567"]);
  assert.equal(validateDetails("manufacturer", { ...ok.details, ntn: "3520212345671" }).details.ntn, "35202-1234567-1"); // individual: NTN is the CNIC
  const bad = validateDetails("manufacturer", { businessName: "", ntn: "123", cnic: "3520-12", address: "x", mobile: "12345" });
  assert.equal(bad.errors.length, 4);
  assert.ok(bad.errors.some((e) => /Registered business name is required/.test(e)));
  assert.ok(bad.errors.some((e) => /13 digits/.test(e)));
  // letters inside numbers are refused, not ignored
  const typo = validateDetails("mill", { ...ok.details, cnic: "38303-4209223-9ll", ntn: "1234567-1ll", mobile: "0300 1234567ll", businessName: "35202-1234567-1" });
  assert.equal(typo.errors.length, 4);
  assert.ok(typo.errors.some((e) => /CNIC number of the account holder can contain only numbers/.test(e)));
  assert.ok(typo.errors.some((e) => /NTN can contain only numbers/.test(e)));
  assert.ok(typo.errors.some((e) => /Mobile number can contain only numbers/.test(e)));
  assert.ok(typo.errors.some((e) => /business name must contain letters/.test(e)));
  const farm = validateDetails("farmer", { legalName: "Muhammad Rahim", cnic: "35202-1234567-1", district: "Rahim Yar Khan", tehsil: "Sadiqabad", landAcres: "12.5", mobile: "03001234567" });
  assert.deepEqual(farm.errors, []);
  assert.equal(farm.details.landAcres, 12.5);
  assert.match(validateDetails("farmer", { ...farm.details, landAcres: "0" }).errors[0], /acres/);
  assert.match(validateDetails("farmer", { ...farm.details, landAcres: "12abc" }).errors[0], /acres/);
  assert.match(validateDetails("farmer", { ...farm.details, legalName: "Rahim 123" }).errors[0], /only letters/);
  const docs = requiredDocs("mill").map((kind) => ({ kind }));
  assert.equal(readyForReview("mill", docs, null), false);
  assert.equal(readyForReview("mill", docs, ok.details), true);
  assert.deepEqual(CHECKLIST("mill").map((c) => c.key), ["name_matches", "cnic_matches", "fbr_name", "fbr_active"]);
  assert.deepEqual(CHECKLIST("farmer").map((c) => c.key), ["name_matches", "cnic_matches", "land_matches"]);
  assert.equal(maskCnic("35202-1234567-1"), "35202-*******-1");
  // whose NTN it is, shown to the administrator
  assert.equal(ntnOwnerNote({ ntn: "38303-4209223-9", cnic: "38303-4209223-9" }).tone, "good");
  assert.match(ntnOwnerNote({ ntn: "35202-1234567-1", cnic: "38303-4209223-9" }).text, /different person/);
  assert.match(ntnOwnerNote({ ntn: "1234567-8", cnic: "38303-4209223-9" }).text, /Company or partnership/);
});

test("ATC-77 importer verification: based in Pakistan (CNIC, NTN, FBR) or abroad (passport, company register) (FR9.5, FR14.1)", () => {
  const pk = { based: "pakistan", businessName: "Karachi Apparel Buyers", ntn: "1234567-8", cnic: "42101-1234567-1", address: "Office 9, Clifton, Karachi", mobile: "0321 1234567" };
  const abroad = { based: "abroad", businessName: "Hamburg Textil Import GmbH", country: "Germany", registrationNumber: "HRB 123456", address: "Hafenstrasse 4, 20457 Hamburg", legalName: "Anna Schmidt", phone: "+49 40 1234567" };
  assert.deepEqual(validateDetails("importer", pk).errors, []);
  assert.deepEqual(validateDetails("importer", abroad).errors, []);
  assert.match(validateDetails("importer", { ...pk, based: undefined }).errors[0], /where your business is registered/);
  assert.deepEqual(requiredDocs("importer", "pakistan"), ["cnic_front", "cnic_back", "ntn"]);
  assert.deepEqual(requiredDocs("importer", "abroad"), ["passport", "company_registration"]);
  assert.deepEqual(requiredDocs("mill", "abroad"), ["cnic_front", "cnic_back", "ntn"]); // only importers can be abroad
  assert.equal(basedOf("importer", abroad), "abroad");
  assert.equal(basedOf("mill", abroad), "pakistan");
  // a foreign importer gives no CNIC or NTN; it gives a passport name, country, registration number and an international phone
  const bad = validateDetails("importer", { ...abroad, country: "Germany1", registrationNumber: "ABC", phone: "0300 1234567", legalName: "Anna 2" });
  assert.equal(bad.errors.length, 4);
  assert.match(validateDetails("importer", { ...abroad, country: "Pakistan" }).errors[0], /choose Pakistan above/);
  // documents: an importer may upload either set; a mill may not upload a passport
  const pdf = new TextEncoder().encode("%PDF-1.7 test");
  assert.equal(documentProblem({ role: "importer", kind: "passport", size: pdf.length, bytes: pdf }), null);
  assert.match(documentProblem({ role: "mill", kind: "passport", size: pdf.length, bytes: pdf }), /does not upload/);
  // ready for review only with the documents of the chosen place
  const pkDocs = [{ kind: "cnic_front" }, { kind: "cnic_back" }, { kind: "ntn" }];
  assert.equal(readyForReview("importer", pkDocs, pk), true);
  assert.equal(readyForReview("importer", pkDocs, abroad), false);
  assert.equal(readyForReview("importer", [{ kind: "passport" }, { kind: "company_registration" }], abroad), true);
  assert.deepEqual(CHECKLIST("importer", "abroad").map((c) => c.key), ["name_matches", "company_matches", "company_registered"]);
  assert.deepEqual(CHECKLIST("importer", "pakistan").map((c) => c.key), ["name_matches", "cnic_matches", "fbr_name", "fbr_active"]);
  // what the account holder is told is still missing before it can submit
  assert.deepEqual(missingForReview("importer", [], abroad), ["Passport, photo page", "Company registration certificate"]);
  assert.deepEqual(missingForReview("importer", [{ kind: "passport" }], undefined), ["your details", "CNIC, front", "CNIC, back", "NTN certificate or company registration"]);
  assert.deepEqual(missingForReview("importer", pkDocs, pk), []);
});
