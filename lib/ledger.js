// Hash chain: every entry stores the SHA-256 of its own canonical content
// plus the hash of the previous entry in the same batch, and the writing
// actor's Ed25519 signature over that hash.
import { createHash } from "node:crypto";
import { verifySignature } from "./signing.js";

export const GENESIS_HASH = "0".repeat(64);

// Key-sorted JSON, so the same event always hashes the same way.
export function stableJson(v) {
  if (Array.isArray(v)) return `[${v.map(stableJson).join(",")}]`;
  if (v && typeof v === "object")
    return `{${Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => `${JSON.stringify(k)}:${stableJson(v[k])}`).join(",")}}`;
  return JSON.stringify(v ?? null);
}

export function canonical(e) {
  // Event entries (disputes and their outcomes) are linked and signed exactly
  // like stage entries, but carry an event object instead of stage values.
  if (e.event) return JSON.stringify([e.batchId, e.seq, "event", e.actorId, stableJson(e.event), e.timestamp, e.prevHash]);
  const fields = [
    e.batchId, e.seq, e.stage, e.actorId,
    e.gsm ?? null, e.grade, e.quantityKg, e.defectRate,
    e.passed, e.timestamp, e.prevHash,
  ];
  // The named receiver is part of the signed record, so changing who a batch
  // was sent to breaks the chain. Entries without a receiver (the importer's,
  // and entries written before receivers existed) hash exactly as before.
  if (e.receiverId) fields.push(e.receiverId);
  // The weight received (FR7.4) and the blocked entry a correction replaces
  // (FR10.3) are signed too. They are tagged, so neither can be mistaken for the
  // other, and entries without them hash exactly as before.
  if (e.receivedKg != null) fields.push(["receivedKg", e.receivedKg]);
  if (e.correctionOf != null) fields.push(["correctionOf", e.correctionOf]);
  return JSON.stringify(fields);
}

export const computeHash = (e) => createHash("sha256").update(canonical(e)).digest("hex");

// entries sorted by seq; publicKeys = { actorId: pem }.
// Returns { valid, brokenAt, results: [{ seq, linkOk, hashOk, sigOk, ok }] }.
export function verifyChain(entries, publicKeys = {}) {
  let prevHash = GENESIS_HASH;
  let brokenAt = null;
  const results = entries.map((e, i) => {
    const linkOk = e.prevHash === prevHash && e.seq === i;
    const hashOk = computeHash(e) === e.hash;
    const sigOk = verifySignature(e.hash, e.signature, publicKeys[e.actorId]);
    const ok = linkOk && hashOk && sigOk;
    if (!ok && brokenAt === null) brokenAt = i;
    prevHash = e.hash;
    return { seq: e.seq, linkOk, hashOk, sigOk, ok };
  });
  return { valid: brokenAt === null, brokenAt, results };
}

// Human-readable reason for a failed entry.
export function failureReason(r) {
  if (!r.hashOk) return "data was changed after it was written, so its hash no longer matches";
  if (!r.linkOk) return "link to the previous entry is broken";
  if (!r.sigOk) return "signature does not match the key of the actor who wrote it";
  return "";
}
