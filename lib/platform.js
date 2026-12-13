// The platform ledger: a hash-linked, signed chain like a batch's, under the ID
// "SYSTEM", for records that belong to no single batch:
//   score_change     Module 4 FE-6, signed by the platform's own key
//   settings_change  FR14.5, signed by the administrator who made the change
// It is checked by the integrity run like every batch.
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { connectDB } from "./db.js";
import { Actor, LedgerEntry, Settings } from "./models.js";
import { computeHash, verifyChain } from "./ledger.js";
import { signHash, generateActorKeys } from "./signing.js";
import { withDefaults, applyForm } from "./settings.js";
import { AppError, requireAdmin } from "./errors.js";

export const SYSTEM_CHAIN = "SYSTEM";
export const PLATFORM_ID = "platform";
export const GENESIS = "0".repeat(64);

// The platform's own account, which signs score changes. Nobody can sign in as
// it: its password is random and never stored anywhere readable.
async function ensurePlatformActor() {
  const found = await Actor.findOne({ actorId: PLATFORM_ID }).select("+encryptedPrivateKey").lean();
  if (found) return found;
  try {
    await Actor.create({ actorId: PLATFORM_ID, name: "Textile Chain platform", role: "admin", verified: true, verificationStatus: "verified",
      passwordHash: await bcrypt.hash(randomBytes(32).toString("hex"), 10), ...generateActorKeys() });
  } catch (e) { if (e.code !== 11000) throw e; }
  return Actor.findOne({ actorId: PLATFORM_ID }).select("+encryptedPrivateKey").lean();
}

/** Appends a signed event to the platform ledger. signerId: PLATFORM_ID or an administrator. */
export async function appendSystemEvent(signerId, event) {
  await connectDB();
  const signer = signerId === PLATFORM_ID ? await ensurePlatformActor()
    : await Actor.findOne({ actorId: signerId }).select("+encryptedPrivateKey").lean();
  if (!signer) throw new AppError("Signing account not found", 401);
  // Two writers can race for the same position: retry with the new last entry.
  for (let attempt = 0; attempt < 5; attempt++) {
    const last = await LedgerEntry.findOne({ batchId: SYSTEM_CHAIN }).sort({ seq: -1 }).lean();
    const entry = { batchId: SYSTEM_CHAIN, seq: last ? last.seq + 1 : 0, actorId: signer.actorId, event,
      timestamp: new Date().toISOString(), prevHash: last ? last.hash : GENESIS };
    entry.hash = computeHash(entry);
    entry.signature = signHash(entry.hash, signer.encryptedPrivateKey);
    try {
      await LedgerEntry.create(entry);
      return entry;
    } catch (e) {
      if (e.code !== 11000) throw e;
    }
  }
  throw new AppError("The platform ledger is busy. Try again.", 409);
}

export async function systemEntries(filter = {}, limit = 50) {
  await connectDB();
  return LedgerEntry.find({ batchId: SYSTEM_CHAIN, ...filter }, { _id: 0, __v: 0 }).sort({ seq: -1 }).limit(limit).lean();
}

export async function verifySystemChain() {
  await connectDB();
  const entries = await LedgerEntry.find({ batchId: SYSTEM_CHAIN }).sort({ seq: 1 }).lean();
  const ids = [...new Set(entries.map((e) => e.actorId))];
  const keys = Object.fromEntries((await Actor.find({ actorId: { $in: ids } }, { actorId: 1, publicKey: 1 }).lean()).map((a) => [a.actorId, a.publicKey]));
  return { ...verifyChain(entries, keys), count: entries.length };
}

// FR14.5: the thresholds in force, read at most every few seconds.
let cache = { at: 0, value: null };
export async function getSettings() {
  if (cache.value && Date.now() - cache.at < 5000) return cache.value;
  await connectDB();
  const doc = await Settings.findOne({ key: "rules" }).lean();
  cache = { at: Date.now(), value: withDefaults(doc?.values) };
  return cache.value;
}

/** An administrator changes thresholds. Written to the ledger with the admin's ID and reason. */
export async function updateSettings(session, input, reason) {
  requireAdmin(session);
  if (!String(reason || "").trim()) throw new AppError("Give a reason for the change. It is written to the ledger with your ID.");
  const current = await getSettings();
  const { settings, changes, errors } = applyForm(current, input);
  if (errors.length) throw new AppError(errors.join(". "));
  if (!changes.length) throw new AppError("Nothing changed.");
  const entry = await appendSystemEvent(session.actorId, { type: "settings_change", changes, reason: String(reason).trim().slice(0, 500) });
  await Settings.updateOne({ key: "rules" }, { $set: { values: settings, updatedBy: session.actorId } }, { upsert: true });
  cache = { at: 0, value: null };
  return { changes, seq: entry.seq };
}
