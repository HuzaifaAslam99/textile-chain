import mongoose from "mongoose";

const ActorSchema = new mongoose.Schema({
  actorId: { type: String, required: true, unique: true, trim: true },
  name: { type: String, required: true },
  passwordHash: { type: String, required: true },
  role: { type: String, enum: ["farmer", "mill", "manufacturer", "importer", "admin"], required: true },
  verified: { type: Boolean, default: false }, // true only when verificationStatus is "verified"; required for a cleared certificate (M9 FE-2)
  verifiedAt: { type: Date, default: null },
  // FR9.5, FR9.6, FR14.1: documents uploaded for verification and the administrator's decision.
  verificationStatus: { type: String, enum: ["unverified", "pending", "verified", "rejected"], default: "unverified" },
  rejectReason: { type: String, default: null },
  reviewedBy: { type: String, default: null },
  reviewedAt: { type: Date, default: null },
  submittedAt: { type: Date, default: null }, // when the account holder last sent it for review
  // Every review decision, oldest first, so rejections stay on record after the account sends again.
  reviewHistory: { type: [{ _id: false, decision: String, reason: String, by: String, at: Date }], default: [] },
  // Details typed in for verification (name, CNIC, NTN, address or land), compared with
  // the documents and FBR's records. Only the owner and administrators see them.
  verificationDetails: { type: mongoose.Schema.Types.Mixed, default: null, select: false },
  // The checklist items the administrator confirmed when approving.
  verificationChecks: { type: [String], default: [] },
  documents: [new mongoose.Schema({
    kind: { type: String, required: true },       // cnic, land_record or ntn
    hash: { type: String, required: true },       // SHA-256, file kept in the Evidence collection
    fileName: String, mimeType: String, size: Number,
    uploadedAt: { type: Date, default: Date.now },
  }, { _id: false })],
  // Module 4 FE-1: the actor's Reliability Score, kept on its profile and updated
  // on each record that counts for it. Every change is also a ledger entry (FE-6).
  score: { type: Number, default: null },
  scoreUpdatedAt: { type: Date, default: null },
  publicKey: { type: String, required: true },
  encryptedPrivateKey: { type: String, required: true, select: false },
}, { timestamps: true });

const BatchSchema = new mongoose.Schema({
  batchId: { type: String, required: true, unique: true },
  createdBy: { type: String, required: true },
  nextStage: { type: Number, default: 0 }, // stage index waiting for an entry
  receiverId: { type: String, default: null, index: true }, // actor named to record the next stage
  status: { type: String, enum: ["in_progress", "blocked", "complete"], default: "in_progress" },
}, { timestamps: true });

const CheckSchema = new mongoose.Schema({ rule: String, passed: Boolean, detail: String }, { _id: false });

// A ledger entry is either a stage entry (stage values and checks) or an event
// entry (a dispute step), which carries an event object instead.
const stageOnly = function () { return !this.event; };
const EntrySchema = new mongoose.Schema({
  batchId: { type: String, required: true, index: true },
  seq: { type: Number, required: true },
  stage: { type: Number, required: stageOnly },
  actorId: { type: String, required: true, index: true },
  gsm: { type: Number, default: null },
  grade: { type: String, required: stageOnly },
  quantityKg: { type: Number, required: stageOnly },
  defectRate: { type: Number, required: stageOnly },
  passed: { type: Boolean, required: stageOnly },
  event: { type: mongoose.Schema.Types.Mixed, default: undefined },
  receiverId: { type: String, default: null }, // actor this batch was sent to (FR10.1)
  // Receipt Mismatch (FR4.8, ER-4): on a receipt that differs from what was sent,
  // the sender it counts against. Derived from signed fields (this entry's failed
  // receipt checks and the previous entry's actor), stored for quick score queries.
  mismatchAgainst: { type: String, default: null, index: true },
  receivedKg: { type: Number, default: null },   // weight that arrived, mill and manufacturer (FR7.4); signed
  correctionOf: { type: Number, default: null }, // seq of the blocked entry this one corrects (FR10.3); signed
  checks: [CheckSchema],
  timestamp: { type: String, required: true }, // ISO string, part of the hash
  prevHash: { type: String, required: true },
  hash: { type: String, required: true },
  signature: { type: String, required: true },
});
// One entry per position per batch: stops two writers forking the chain.
EntrySchema.index({ batchId: 1, seq: 1 }, { unique: true });
// Lookups by receiver: dashboards list batches addressed to an actor.
EntrySchema.index({ receiverId: 1 });

// M9: one certificate per batch, issued at its first cleared dispatch. Its
// status is recalculated from the ledger every time; only a revocation is stored.
const CertificateSchema = new mongoose.Schema({
  batchId: { type: String, required: true, unique: true },
  certificateNo: { type: String, required: true, unique: true },
  issuedAt: { type: Date, required: true },
  revokedAt: { type: Date, default: null },
  revokeReason: { type: String, default: null },
  revokedBy: { type: String, enum: ["dispute", "integrity", null], default: null },
});

const sub = (fields) => new mongoose.Schema(fields, { _id: false });
const EvidenceRef = sub({ hash: String, fileName: String });
const DisputeSchema = new mongoose.Schema({
  disputeId: { type: String, required: true, unique: true },
  batchId: { type: String, required: true, index: true },
  filedBy: { type: String, required: true },
  against: { type: String, required: true, index: true },
  reason: { type: String, required: true },
  evidence: { type: EvidenceRef, required: true },
  filedAt: { type: Date, required: true },
  status: { type: String, enum: ["open", "responded", "escalated", "resolved"], default: "open" },
  response: { type: sub({ statement: String, evidenceHash: String, fileName: String, at: Date }), default: null },
  proposal: { type: sub({ by: String, outcome: String, reason: String, at: Date }), default: null },
  lab: { type: sub({ name: String, reportNo: String, evidenceHash: String, fileName: String, submittedBy: String }), default: null },
  outcome: { type: String, enum: ["upheld", "rejected", null], default: null },
  outcomeReason: { type: String, default: null },
  resolvedBy: { type: String, enum: ["agreement", "laboratory", "administrator", null], default: null },
  resolvedAt: { type: Date, default: null },
});

// Evidence files, stored once per SHA-256 hash; the hash is what goes into the ledger.
const EvidenceSchema = new mongoose.Schema({
  hash: { type: String, required: true, unique: true },
  fileName: { type: String, required: true },
  mimeType: { type: String, required: true },
  size: { type: Number, required: true },
  data: { type: Buffer, required: true },
  uploadedBy: { type: String, required: true },
  uploadedAt: { type: Date, default: Date.now },
});

// FR14.5: the thresholds in force. One document; every change is also a ledger entry.
const SettingsSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  values: { type: mongoose.Schema.Types.Mixed, required: true },
  updatedBy: String,
}, { timestamps: true });
// Registers a model, replacing one left from before this file was reloaded. Without this,
// the development server keeps the old schema after a code update and Mongoose silently
// drops any new field it does not know (for example verificationDetails).
function define(name, schema) {
  const old = mongoose.models[name];
  if (old) {
    // Reuse it unless it is missing a field this file defines.
    if (Object.keys(schema.paths).every((p) => old.schema.paths[p])) return old;
    mongoose.deleteModel(name);
  }
  return mongoose.model(name, schema);
}

export const Settings = define("Settings", SettingsSchema);
export const Certificate = define("Certificate", CertificateSchema);
export const Dispute = define("Dispute", DisputeSchema);
export const Evidence = define("Evidence", EvidenceSchema);
export const Actor = define("Actor", ActorSchema);
export const Batch = define("Batch", BatchSchema);
export const LedgerEntry = define("LedgerEntry", EntrySchema);
