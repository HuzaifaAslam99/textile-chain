// Business logic shared by API routes and server pages.
import { connectDB } from "./db.js";
import { band } from "./insights.js";
import { createHash } from "node:crypto";
import { Actor, Batch, LedgerEntry, Certificate, Dispute, Evidence } from "./models.js";
import { signHash } from "./signing.js";
import { computeHash, verifyChain, failureReason, GENESIS_HASH } from "./ledger.js";
import { runChecks, isReceiptStage, recordsReceivedWeight, outcome } from "./rules.js";
import { STAGES, GRADES, ROLE_LABELS } from "./stages.js";
import { certificateStatus, certificateNumber, shouldIssue, firstClearedFarmEntry } from "./certificate.js";
import { correctionTarget } from "./corrections.js";
import { AppError, requireAdmin } from "./errors.js";
import { MAX_DOC_BYTES as MAX_EVIDENCE } from "./documents.js"; // dispute evidence: same 5 MB limit as verification documents
import { getSettings, verifySystemChain, SYSTEM_CHAIN } from "./platform.js";
import { honestyScores, refreshScores } from "./reliability.js";

export { AppError, honestyScores };
import { validateFiling, applyAction, effectiveStatus, escalatesOn, DisputeError } from "./disputes.js";


function parseInput(body, stage) {
  const num = (v) => (v === "" || v == null ? NaN : Number(v));
  const input = {
    grade: String(body.grade || "").toUpperCase(),
    quantityKg: num(body.quantityKg),
    defectRate: num(body.defectRate),
    gsm: stage === 0 ? null : num(body.gsm), // raw cotton has no GSM
  };
  if (!GRADES.includes(input.grade)) throw new AppError("Grade must be A, B, C or D");
  if (!(input.quantityKg > 0)) throw new AppError("Quantity must be a positive number");
  if (!(input.defectRate >= 0 && input.defectRate <= 100)) throw new AppError("Defect rate must be 0–100");
  if (stage > 0 && !(input.gsm > 0)) throw new AppError("GSM must be a positive number");
  // FR7.4: the mill and the manufacturer may give the weight that arrived;
  // if they leave it out, it is taken to be the weight that was sent.
  if (recordsReceivedWeight(stage) && body.receivedKg !== undefined && body.receivedKg !== "" && body.receivedKg !== null) {
    input.receivedKg = num(body.receivedKg);
    if (!(input.receivedKg > 0)) throw new AppError("Received weight must be a positive number");
  }
  return input;
}

// FR10.1: a batch is sent to a named, registered actor of the next stage.
// Returns the receiver's actorId, or null at the last stage (the importer sends to no one).
async function resolveReceiver(body, stage, actor) {
  if (stage === STAGES.length - 1) return null;
  const next = STAGES[stage + 1];
  const receiverId = String(body.receiverId || "").trim();
  if (!receiverId) throw new AppError(`Choose the ${ROLE_LABELS[next.role].toLowerCase()} you are sending this batch to`);
  const receiver = await Actor.findOne({ actorId: receiverId }, { role: 1, verified: 1 }).lean();
  if (!receiver || receiver.role !== next.role)
    throw new AppError(`${receiverId} is not a registered ${ROLE_LABELS[next.role].toLowerCase()}`);
  // Verified-only trading: a batch can be sent only to a verified account.
  if (!receiver.verified) throw new AppError(`${receiverId} is not verified yet, so it cannot receive batches`);
  return receiverId;
}

// Accounts the next stage can be sent to, for the "Send to" picker: every verified
// account with the next stage's role, with its score, band, and when this sender last
// sent it a batch. Unverified accounts cannot receive batches, so they are not listed.
// Ordering and search: lib/receivers.js.
export async function receiversFor(stage, senderId = null) {
  if (stage < 0 || stage >= STAGES.length - 1) return [];
  await connectDB();
  const actors = await Actor.find({ role: STAGES[stage + 1].role, verified: true }, { _id: 0, actorId: 1, name: 1, verified: 1 }).lean();
  const ids = actors.map((a) => a.actorId);
  const [scores, history] = await Promise.all([
    honestyScores(ids),
    senderId
      ? LedgerEntry.aggregate([
          { $match: { actorId: senderId, event: null, passed: true, receiverId: { $in: ids } } },
          { $group: { _id: "$receiverId", lastSentAt: { $max: "$timestamp" }, lots: { $sum: 1 } } },
        ])
      : [],
  ]);
  const sent = Object.fromEntries(history.map((h) => [h._id, h]));
  return actors.map((a) => {
    const score = scores[a.actorId]?.score ?? null;
    return { actorId: a.actorId, name: a.name, verified: Boolean(a.verified), score,
      band: band(score).label,
      lastSentAt: sent[a.actorId]?.lastSentAt ?? null, lotsSent: sent[a.actorId]?.lots ?? 0 };
  });
}

export async function getEntries(batchId) {
  await connectDB();
  return LedgerEntry.find({ batchId }).sort({ seq: 1 }).lean();
}

// Records an entry for the batch's next stage. Returns { batch, entry }.
export async function recordEntry({ batchId, actor, body, isNewBatch = false }) {
  await connectDB();
  // Verified-only trading: an account records, sends and receives batches once an administrator has verified it.
  const self = await Actor.findOne({ actorId: actor.actorId }, { verified: 1 }).lean();
  if (!self?.verified) throw new AppError("Your account must be verified before you can record batches. Send your details and documents from Account verification.", 403);
  const rules = await getSettings(); // FR14.5: the thresholds in force now
  let batch = await Batch.findOne({ batchId });
  const correctionOf = body?.correctionOf != null && body.correctionOf !== "" ? Number(body.correctionOf) : null;

  if (isNewBatch) {
    if (actor.role !== "farmer") throw new AppError("Only farmers can register batches", 403);
    if (batch) throw new AppError("Batch ID already exists");
  } else {
    if (!batch) throw new AppError("Batch not found", 404);
    if (batch.status === "complete") throw new AppError("Batch has already reached the importer");
    if (batch.status === "blocked" && correctionOf == null)
      throw new AppError("Batch is blocked: it failed a rule check. The actor whose entry was blocked can submit a correction.");
    if (STAGES[batch.nextStage].role !== actor.role)
      throw new AppError(`This batch is waiting for the ${STAGES[batch.nextStage].label} stage`, 403);
  }

  const entries = isNewBatch ? [] : await LedgerEntry.find({ batchId }).sort({ seq: 1 }).lean();
  // Refuse to extend a chain that has already been tampered with.
  if (entries.length && !verifyChain(entries, await publicKeysFor(entries)).valid)
    throw new AppError("Chain integrity check failed for this batch: new entries are refused", 409);
  const stageEntries = entries.filter((e) => !e.event);

  // FR10.3: a correction replaces the latest blocked entry, by the actor who recorded it.
  let stage = isNewBatch ? 0 : batch.nextStage;
  let corrected = null;
  if (correctionOf != null) {
    corrected = batch ? correctionTarget(batch, stageEntries, actor.actorId) : null;
    if (!corrected || corrected.seq !== correctionOf)
      throw new AppError("Only the latest blocked entry of a batch can be corrected, by the actor who recorded it", 409);
    stage = corrected.stage;
  }

  // The rules compare with the latest passed entry of the stage before.
  const prev = stage > 0 ? stageEntries.filter((e) => e.stage === stage - 1 && e.passed).at(-1) || null : null;
  if (stage > 0 && !prev) throw new AppError("The previous stage has no accepted entry", 409);
  // Only the named receiver may record the next stage. The name is read from the
  // previous entry, which is hashed and signed, so it cannot be redirected quietly.
  // Entries written before receivers existed name no one and stay open to the role.
  if (prev?.receiverId && prev.receiverId !== actor.actorId)
    throw new AppError(`This batch was sent to ${prev.receiverId}, not to you`, 403);

  const input = parseInput(body, stage);
  const receiverId = await resolveReceiver(body, stage, actor);
  const checks = runChecks(stage, prev, input, rules);
  // passed: the actor's own checks. A receipt that differs from what was sent is a
  // Receipt Mismatch against the sender, never a block on the receiver (FR4.8, FR7.4, ER-4).
  const { passed, mismatch } = outcome(checks);
  const mismatchAgainst = mismatch ? prev.actorId : null;

  const entry = {
    batchId, seq: entries.length, stage, actorId: actor.actorId, ...input, receiverId,
    passed, timestamp: new Date().toISOString(), prevHash: entries.length ? entries.at(-1).hash : GENESIS_HASH,
    ...(corrected ? { correctionOf: corrected.seq } : {}),
  };
  entry.hash = computeHash(entry);
  const signer = await Actor.findOne({ actorId: actor.actorId }).select("+encryptedPrivateKey").lean();
  if (!signer) throw new AppError("Your account no longer exists", 401);
  entry.signature = signHash(entry.hash, signer.encryptedPrivateKey);

  if (isNewBatch) batch = await Batch.create({ batchId, createdBy: actor.actorId });
  try {
    await LedgerEntry.create({ ...entry, checks, mismatchAgainst });
  } catch (e) {
    if (e.code === 11000) throw new AppError("Another entry was recorded at the same time. Refresh and retry.", 409);
    throw e;
  }

  batch.status = !passed ? "blocked" : isReceiptStage(stage) ? "complete" : "in_progress";
  batch.nextStage = passed ? stage + 1 : stage;
  batch.receiverId = receiverId;
  await batch.save();
  // M9 FE-1: the first cleared farm entry issues the batch's certificate.
  if (stage === 0 && passed) await issueCertificate(batchId, entry.hash);

  // Module 4: the recorder's score, and the sender's after a Receipt Mismatch.
  const failText = (rule) => checks.filter((c) => !c.passed && rule(c.rule)).map((c) => c.detail).join("; ");
  const causes = { [actor.actorId]: { kind: corrected ? "correction" : "entry", good: passed, batchId, stageLabel: STAGES[stage].label, detail: failText((r) => !r.startsWith("receipt_")) } };
  if (mismatchAgainst) causes[mismatchAgainst] = { kind: "mismatch", batchId, by: actor.actorId, detail: failText((r) => r.startsWith("receipt_")) };
  try { await refreshScores(causes); } catch (e) { console.error("Score refresh failed; run npm run rescore", e); }

  return { batch: batch.toObject(), entry: { ...entry, checks, mismatchAgainst } };
}

async function issueCertificate(batchId, firstHash) {
  try {
    return (await Certificate.create({ batchId, certificateNo: certificateNumber(firstHash), issuedAt: new Date() })).toObject();
  } catch (e) {
    if (e.code === 11000) return Certificate.findOne({ batchId }).lean();
    throw e;
  }
}

// Appends a signed event entry (a dispute step) to a batch's chain.
async function appendEvent(batchId, actor, event) {
  const entries = await LedgerEntry.find({ batchId }).sort({ seq: 1 }).lean();
  if (!entries.length) throw new AppError("Batch not found", 404);
  if (!verifyChain(entries, await publicKeysFor(entries)).valid)
    throw new AppError("Chain integrity check failed for this batch: new entries are refused", 409);
  const entry = { batchId, seq: entries.length, actorId: actor.actorId, event, timestamp: new Date().toISOString(), prevHash: entries.at(-1).hash };
  entry.hash = computeHash(entry);
  const signer = await Actor.findOne({ actorId: actor.actorId }).select("+encryptedPrivateKey").lean();
  if (!signer) throw new AppError("Your account no longer exists", 401);
  entry.signature = signHash(entry.hash, signer.encryptedPrivateKey);
  try {
    await LedgerEntry.create(entry);
  } catch (e) {
    if (e.code === 11000) throw new AppError("Another entry was recorded at the same time. Refresh and retry.", 409);
    throw e;
  }
  return entry;
}

export async function publicKeysFor(entries) {
  await connectDB();
  const ids = [...new Set(entries.map((e) => e.actorId))];
  const actors = await Actor.find({ actorId: { $in: ids } }, { actorId: 1, publicKey: 1 }).lean();
  return Object.fromEntries(actors.map((a) => [a.actorId, a.publicKey]));
}

export async function verifyBatch(batchId) {
  const entries = await getEntries(batchId);
  const chain = verifyChain(entries, await publicKeysFor(entries));
  const bad = chain.brokenAt === null ? null : chain.results[chain.brokenAt];
  return { ...chain, count: entries.length, reason: bad ? failureReason(bad) : null };
}

// M4: honesty score = passed entries / total entries.

// M9: everything the batch page and the public certificate show. The status is
// recalculated from the ledger on every call (FE-3); a revocation is stored.
export async function certificateFor(batchId) {
  await connectDB();
  // Round 1: everything stored about the batch, in parallel.
  const [batch, entries, disputes, stored] = await Promise.all([
    Batch.findOne({ batchId }).lean(),
    getEntries(batchId),
    listDisputes(batchId),
    Certificate.findOne({ batchId }).lean(),
  ]);
  if (!batch) return null;
  const stageEntries = entries.filter((e) => !e.event);
  const events = entries.filter((e) => e.event);
  const chainIds = [...new Set(stageEntries.map((e) => e.actorId))];
  const allIds = [...new Set(entries.map((e) => e.actorId))];
  // Round 2: the actors (names, verification, public keys) and their scores.
  const [docs, scores] = await Promise.all([
    Actor.find({ actorId: { $in: allIds } }, { actorId: 1, name: 1, role: 1, verified: 1, publicKey: 1 }).lean(),
    honestyScores(chainIds),
  ]);
  const chain = verifyChain(entries, Object.fromEntries(docs.map((a) => [a.actorId, a.publicKey])));
  const actors = Object.fromEntries(docs.map((a) => [a.actorId, { name: a.name, role: a.role, verified: Boolean(a.verified), score: scores[a.actorId]?.score ?? null }]));

  let certificate = stored;
  // Batches recorded before certificates were stored get theirs on first view.
  if (!certificate && shouldIssue(stageEntries)) certificate = await issueCertificate(batchId, firstClearedFarmEntry(stageEntries).hash);
  const { minScore } = await getSettings();
  const result = certificateStatus({ certificate, chain, batch, stageEntries, actors, disputes, minScore });
  if (result.revokeNow && certificate) {
    certificate = await Certificate.findOneAndUpdate({ batchId, revokedAt: null },
      { revokedAt: new Date(), revokeReason: result.revokeNow.reason, revokedBy: result.revokeNow.by }, { new: true }).lean()
      || await Certificate.findOne({ batchId }).lean();
  }
  return { batch, entries: stageEntries, events, chain, actors, disputes, certificate, status: result.status, conditions: result.conditions, minScore };
}

export async function storeEvidence(file, actorId) {
  if (!file || typeof file.arrayBuffer !== "function" || !file.size) return null;
  if (file.size > MAX_EVIDENCE) throw new AppError("Evidence files can be at most 5 MB");
  const data = Buffer.from(await file.arrayBuffer());
  const hash = createHash("sha256").update(data).digest("hex");
  const fileName = String(file.name || "evidence").slice(0, 120);
  await Evidence.updateOne({ hash }, { $setOnInsert: { hash, fileName, mimeType: file.type || "application/octet-stream", size: data.length, data, uploadedBy: actorId } }, { upsert: true });
  return { hash, fileName };
}

export async function listDisputes(batchId) {
  await connectDB();
  const list = await Dispute.find({ batchId }).sort({ filedAt: -1 }).lean();
  const now = new Date();
  for (const d of list) {
    const s = effectiveStatus(d, now);
    if (s === "escalated" && d.status !== "escalated") { await Dispute.updateOne({ _id: d._id, status: d.status }, { status: "escalated" }); d.status = s; }
    d.escalatesOn = escalatesOn(d);
  }
  return list;
}

const asAppError = (fn) => async (...args) => {
  try { return await fn(...args); } catch (e) { throw e instanceof DisputeError ? new AppError(e.message, e.status) : e; }
};

export const fileDispute = asAppError(async ({ batchId, actor, against, reason, file }) => {
  await connectDB();
  const entries = await LedgerEntry.find({ batchId, event: null }, { actorId: 1 }).lean();
  if (!entries.length) throw new AppError("Batch not found", 404);
  const chainActors = [...new Set(entries.map((e) => e.actorId))];
  const active = (await listDisputes(batchId)).filter((d) => d.status !== "resolved").length;
  // Validate everything before storing the file, so a refused filing leaves nothing behind.
  validateFiling({ chainActors, actor, against, reason, evidence: file?.size ? { hash: "pending" } : null, activeDisputes: active });
  const evidence = await storeEvidence(file, actor.actorId);
  const { reason: r, event } = validateFiling({ chainActors, actor, against, reason, evidence, activeDisputes: active });
  const disputeId = `D-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
  const entry = await appendEvent(batchId, actor, { ...event, disputeId });
  await Dispute.create({ disputeId, batchId, filedBy: actor.actorId, against, reason: r, evidence, filedAt: new Date(entry.timestamp) });
  return { disputeId };
});

export const disputeAction = asAppError(async ({ disputeId, actor, action, fields, file }) => {
  await connectDB();
  const d = await Dispute.findOne({ disputeId }).lean();
  if (!d) throw new AppError("Dispute not found", 404);
  // Check the action is allowed before storing any file.
  const needsFile = action === "respond" || action === "lab";
  applyAction(d, action, actor, { ...fields, evidence: needsFile && file?.size ? { hash: "pending" } : undefined });
  const evidence = needsFile ? await storeEvidence(file, actor.actorId) : undefined;
  const { set, event } = applyAction(d, action, actor, { ...fields, evidence });
  await appendEvent(d.batchId, actor, event);
  const updated = await Dispute.findOneAndUpdate({ disputeId, status: d.status }, set, { new: true }).lean();
  if (!updated) throw new AppError("The dispute changed while you were working on it. Refresh and retry.", 409);
  if (set.status === "resolved" && set.outcome === "upheld") {
    await certificateFor(d.batchId); // revokes at once (M9 FE-6)
    try { await refreshScores({ [d.against]: { kind: "dispute", batchId: d.batchId, disputeId } }); } catch (e) { console.error("Score refresh failed; run npm run rescore", e); }
  }
  return { dispute: updated };
});

// Evidence can be downloaded by the two parties of a dispute that cites it and by administrators.
export async function evidenceFor(hash, session) {
  await connectDB();
  const cites = await Dispute.findOne({ $or: [{ "evidence.hash": hash }, { "response.evidenceHash": hash }, { "lab.evidenceHash": hash }] }).lean();
  if (!cites) throw new AppError("Evidence not found", 404);
  if (session.role !== "admin" && ![cites.filedBy, cites.against].includes(session.actorId))
    throw new AppError("Only the parties to this dispute can open its evidence", 403);
  return Evidence.findOne({ hash }).lean();
}

// ---------------------------------------------------------------- administration


// Kept for scripts and tests: an administrator approves an account. Approval
// requires the account's verification documents (lib/verification.js).
export async function verifyActor(session, actorId) {
  const { reviewVerification } = await import("./verification.js");
  const { CHECKLIST, basedOf } = await import("./documents.js");
  const a = await Actor.findOne({ actorId }, { role: 1, verificationDetails: 1 }).lean();
  return reviewVerification(session, actorId, { decision: "approve", checks: a ? CHECKLIST(a.role, basedOf(a.role, a.verificationDetails)).map((c) => c.key) : [] });
}

// Re-verifies every batch (M1 FE-7, run nightly by scripts/integrity.js) and
// revokes the certificate of any batch whose chain no longer verifies (M9 FE-6).
export async function runIntegrityCheck() {
  await connectDB();
  const batches = await Batch.find({}, { batchId: 1 }).lean();
  const failed = [];
  for (const { batchId } of batches) {
    const v = await verifyBatch(batchId);
    if (!v.valid) {
      failed.push({ batchId, brokenAt: v.brokenAt, reason: v.reason });
      await Certificate.updateOne({ batchId, revokedAt: null },
        { revokedAt: new Date(), revokeReason: `Integrity check failed at entry ${v.brokenAt}: the record was changed after it was signed`, revokedBy: "integrity" });
    }
  }
  // The platform ledger (score changes, settings changes) is checked the same way.
  const system = await verifySystemChain();
  if (!system.valid) failed.push({ batchId: SYSTEM_CHAIN, brokenAt: system.brokenAt, reason: system.reason || "the platform ledger no longer matches what was signed" });
  // Batches and the platform ledger are reported separately: the platform ledger is not a batch.
  const batchFailures = failed.filter((f) => f.batchId !== SYSTEM_CHAIN).length;
  return { checked: batches.length, batchFailures, platformEntries: system.count || 0, platformValid: system.valid !== false, failed, at: new Date().toISOString() };
}

export async function adminOverview() {
  await connectDB();
  const open = await Dispute.find({ status: { $ne: "resolved" } }).sort({ filedAt: 1 }).lean();
  const now = new Date();
  for (const d of open) { d.status = effectiveStatus(d, now); d.escalatesOn = escalatesOn(d); }
  const resolved = await Dispute.find({ status: "resolved" }).sort({ resolvedAt: -1 }).limit(10).lean();
  const { verificationQueue, verifiedAccounts, rejectedAccounts } = await import("./verification.js");
  const [{ pending, notReady }, verified, rejected] = await Promise.all([verificationQueue(), verifiedAccounts(), rejectedAccounts()]);
  const revoked = await Certificate.find({ revokedAt: { $ne: null } }).sort({ revokedAt: -1 }).limit(10).lean();
  return { open, resolved, pending, notReady, verified, rejected, revoked };
}

export function newBatchId() {
  const d = new Date();
  const ymd = d.toISOString().slice(0, 10).replace(/-/g, "");
  return `TC-${ymd}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
}
