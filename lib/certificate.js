// M9: the rules that decide a certificate's payment status. Pure functions,
// so every rule is unit-tested without a database (tests/unit/certificate.test.js).
import { STAGES } from "./stages.js";
import { currentEntries, correctedPairs } from "./corrections.js";

export const MIN_SCORE = Number(process.env.CERT_MIN_SCORE || 60); // lowest score allowed in a cleared chain

export const STATUS_TEXT = {
  cleared: "Cleared for payment",
  not_recommended: "Payment not recommended",
  disputed: "Payment not recommended: dispute open",
  revoked: "Certificate revoked",
  not_issued: "No certificate issued",
};

// The certificate number is taken from the hash of the batch's first entry,
// so it is fixed at issue and can't be chosen by anyone.
export const certificateNumber = (firstHash) =>
  firstHash.slice(0, 16).toUpperCase().match(/.{4}/g).join("-");

// A certificate is issued when the batch's first dispatch is cleared: the first
// farm entry that passed its checks (a correction of a blocked lot counts).
export const firstClearedFarmEntry = (stageEntries) => stageEntries.find((e) => e.stage === 0 && e.passed) || null;
export const shouldIssue = (stageEntries) => Boolean(firstClearedFarmEntry(stageEntries));

/**
 * certificate: { certificateNo, issuedAt, revokedAt, revokeReason } or null
 * chain:       { valid, brokenAt }
 * batch:       { status }
 * stageEntries: stage entries of the batch, in order
 * actors:      { actorId: { name, verified, score } } for every actor in the chain
 * disputes:    [{ disputeId, status (effective), outcome, reason }]
 * Returns { status, conditions: [{ key, label, ok, detail }], revokeNow }
 */
export function certificateStatus({ certificate, chain, batch, stageEntries, actors, disputes, minScore = MIN_SCORE }) {
  const chainActors = [...new Set(stageEntries.map((e) => e.actorId))];
  const name = (id) => actors[id]?.name || id;
  const last = STAGES.length - 1;
  // Entries in force: a blocked entry that a passing correction replaced (FR10.3) no longer
  // holds the batch, though it stays in the ledger and in the actor's score.
  const current = currentEntries(stageEntries);
  const corrected = correctedPairs(stageEntries);
  const receipt = current.find((e) => e.stage === last);
  // A receipt that differed from what was sent is a Receipt Mismatch against the sender
  // (FR4.8, FR7.4). Receipts from before the receipt rules had passed: false at the last stage.
  const mismatches = stageEntries.filter((e) => e.mismatchAgainst || (e.stage === last && !e.passed));
  const failed = current.filter((e) => !e.passed && e.stage !== last);
  const active = disputes.filter((d) => d.status !== "resolved");
  const upheld = disputes.filter((d) => d.status === "resolved" && d.outcome === "upheld");
  const unverified = chainActors.filter((id) => !actors[id]?.verified);
  const lowScore = chainActors.filter((id) => (actors[id]?.score ?? 0) < minScore);
  const importerDone = batch.status === "complete" && Boolean(receipt) && mismatches.length === 0;
  const senderOf = (e) => e.mismatchAgainst || stageEntries.filter((x) => x.stage === e.stage - 1 && x.passed).at(-1)?.actorId;

  const conditions = [
    { key: "integrity", label: "The record is intact: every hash, link and signature verifies", ok: chain.valid,
      detail: chain.valid ? null : `Integrity check failed at entry ${chain.brokenAt}` },
    { key: "receipt", label: "The importer has confirmed receipt, and every receipt matched what was sent", ok: importerDone,
      detail: mismatches.length
        ? mismatches.map((e) => `Receipt Mismatch against ${name(senderOf(e))}: ${(e.checks || []).filter((c) => !c.passed && (c.rule?.startsWith("receipt_") || e.stage === last)).map((c) => c.detail).join("; ")}`).join(". ")
        : importerDone ? null : batch.status === "blocked" ? "The batch was blocked before it reached the importer" : "The batch has not reached the importer yet" },
    { key: "checks", label: "No stage is blocked or has an uncorrected failed check", ok: failed.length === 0,
      detail: failed.length ? failed.map((e) => `${STAGES[e.stage].label} failed: ${(e.checks || []).filter((c) => !c.passed && !c.rule?.startsWith("receipt_")).map((c) => c.detail).join("; ")}`).join(". ")
        : corrected.length ? corrected.map((p) => `${STAGES[p.blocked.stage].label} entry ${p.blocked.seq} was blocked and corrected in entry ${p.correction.seq}`).join(". ") : null },
    { key: "disputes", label: "No dispute is open or was upheld", ok: active.length === 0 && upheld.length === 0,
      detail: active.length ? `Dispute ${active[0].disputeId} is ${active[0].status}` : upheld.length ? `Dispute ${upheld[0].disputeId} was upheld` : null },
    { key: "verified", label: "Every actor in the chain is a verified account", ok: unverified.length === 0,
      detail: unverified.length ? `Not verified: ${unverified.map(name).join(", ")}` : null },
    { key: "scores", label: `Every actor in the chain has a reliability score of at least ${minScore}`, ok: lowScore.length === 0,
      detail: lowScore.length ? lowScore.map((id) => `${name(id)} has ${actors[id]?.score ?? 0}`).join(", ") : null },
  ];

  if (!certificate) return { status: "not_issued", conditions, revokeNow: null };
  // A revocation is permanent: once revoked, the certificate stays revoked.
  if (certificate.revokedAt) return { status: "revoked", conditions, revokeNow: null };
  if (!chain.valid) return { status: "revoked", conditions, revokeNow: { reason: `Integrity check failed at entry ${chain.brokenAt}: the record was changed after it was signed`, by: "integrity" } };
  if (upheld.length) return { status: "revoked", conditions, revokeNow: { reason: `Dispute ${upheld[0].disputeId} was upheld: ${upheld[0].outcomeReason || upheld[0].reason}`, by: "dispute" } };
  if (active.length) return { status: "disputed", conditions, revokeNow: null };
  return { status: conditions.every((c) => c.ok) ? "cleared" : "not_recommended", conditions, revokeNow: null };
}
