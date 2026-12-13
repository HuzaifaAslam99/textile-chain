// FR9.5, FR9.6, FR14.1: an actor types in its details and uploads verification
// documents; an administrator checks them (including FBR's online records for an
// NTN) and approves or rejects. Files are kept by their SHA-256 in the Evidence
// collection and can be opened only by their owner and administrators.
import { createHash } from "node:crypto";
import { connectDB } from "./db.js";
import { Actor, Evidence } from "./models.js";
import { AppError, requireAdmin } from "./errors.js";
import { documentProblem, sniffType, readyForReview, statusOf, requiredDocs, validateDetails, DETAIL_FIELDS, CHECKLIST, basedOf, missingForReview } from "./documents.js";

const docView = ({ kind, hash, fileName, size, uploadedAt }) => ({ kind, hash, fileName, size, uploadedAt });

// After a change by the account holder. Saving or uploading never sends the account for
// review on its own; the account holder does that with submitForReview. A submitted account
// that is no longer complete (an importer switching between Pakistan and abroad) is withdrawn.
async function settleStatus(actorId) {
  const a = await Actor.findOne({ actorId }).select("+verificationDetails").lean();
  if (statusOf(a) === "verified") return "verified";
  if (a.verificationStatus === "pending" && !readyForReview(a.role, a.documents, a.verificationDetails)) {
    await Actor.updateOne({ actorId }, { $set: { verificationStatus: "unverified" } });
    return "unverified";
  }
  return a.verificationStatus || "unverified";
}

/** Sends the account to the administrator, once every required detail and document is in. */
export async function submitForReview(session) {
  const actor = await ownAccount(session);
  const a = await Actor.findOne({ actorId: actor.actorId }).select("+verificationDetails").lean();
  const missing = missingForReview(a.role, a.documents, a.verificationDetails);
  if (missing.length) throw new AppError(`Still needed before it can be sent for review: ${missing.join(", ")}`, 409);
  await Actor.updateOne({ actorId: a.actorId }, { $set: { verificationStatus: "pending", rejectReason: null, submittedAt: new Date() } });
  return { status: "pending" };
}

async function ownAccount(session) {
  await connectDB();
  const actor = await Actor.findOne({ actorId: session.actorId }).lean();
  if (!actor || actor.role === "admin") throw new AppError("Only supply chain accounts are verified", 403);
  if (statusOf(actor) === "verified") throw new AppError("This account is already verified. Ask an administrator if your details or documents have changed.", 409);
  return actor;
}

// While an account waits for review its details and documents are frozen, so the administrator
// approves exactly what they reviewed. The account holder withdraws the request to change something.
async function editableAccount(session) {
  const actor = await ownAccount(session);
  if (actor.verificationStatus === "pending")
    throw new AppError("Your account is waiting for review. Withdraw it from review to make changes, then submit it again.", 409);
  return actor;
}

/** Takes a submitted account back out of review so its holder can change it. */
export async function withdrawFromReview(session) {
  const actor = await ownAccount(session);
  if (actor.verificationStatus !== "pending") throw new AppError("This account is not waiting for review", 409);
  await Actor.updateOne({ actorId: actor.actorId, verificationStatus: "pending" }, { $set: { verificationStatus: "unverified" } });
  return { status: "unverified" };
}

/** Saves the typed details (name, CNIC, NTN, address or land). */
export async function saveDetails(session, input) {
  const actor = await editableAccount(session);
  const { details, errors } = validateDetails(actor.role, input);
  if (errors.length) throw new AppError(errors.join(". "));
  await Actor.updateOne({ actorId: actor.actorId }, { $set: { verificationDetails: { ...details, updatedAt: new Date() } } });
  return { status: await settleStatus(actor.actorId), details };
}

/** Uploads (or replaces) one document. */
export async function uploadDocument(session, kind, file) {
  const actor = await editableAccount(session);
  const bytes = file && typeof file.arrayBuffer === "function" ? new Uint8Array(await file.arrayBuffer()) : new Uint8Array();
  const problem = documentProblem({ role: actor.role, kind, size: bytes.length, bytes });
  if (problem) throw new AppError(problem);
  const data = Buffer.from(bytes);
  const hash = createHash("sha256").update(data).digest("hex");
  const mimeType = sniffType(bytes);
  const fileName = String(file.name || kind).slice(0, 120);
  await Evidence.updateOne({ hash }, { $setOnInsert: { hash, fileName, mimeType, size: data.length, data, uploadedBy: actor.actorId } }, { upsert: true });
  const documents = [...(actor.documents || []).filter((d) => d.kind !== kind), { kind, hash, fileName, mimeType, size: data.length, uploadedAt: new Date() }];
  await Actor.updateOne({ actorId: actor.actorId }, { $set: { documents } });
  return { status: await settleStatus(actor.actorId), documents: documents.map(docView) };
}

/** The account's verification state, for its own Account page. */
export async function myVerification(session) {
  await connectDB();
  const a = await Actor.findOne({ actorId: session.actorId }).select("+verificationDetails").lean();
  if (!a) throw new AppError("Account not found", 404);
  const status = statusOf(a) === "pending" && !readyForReview(a.role, a.documents, a.verificationDetails) ? "unverified" : statusOf(a);
  const based = basedOf(a.role, a.verificationDetails);
  return { role: a.role, status, rejectReason: a.rejectReason, verifiedAt: a.verifiedAt, based, required: requiredDocs(a.role, based),
    fields: DETAIL_FIELDS(a.role, based), details: a.verificationDetails || {}, documents: (a.documents || []).map(docView) };
}

/**
 * FR14.1: approve or reject. Approval needs every document and detail, and every
 * checklist item confirmed; the confirmed items are saved with the decision.
 * A rejection needs a reason, which the account holder sees.
 */
export async function reviewVerification(session, actorId, { decision, reason, checks = [] }) {
  requireAdmin(session);
  await connectDB();
  const a = await Actor.findOne({ actorId, role: { $ne: "admin" } }).select("+verificationDetails").lean();
  if (!a) throw new AppError("Actor not found", 404);
  const now = new Date();
  const reviewed = { reviewedBy: session.actorId, reviewedAt: now };
  const log = (decision, reason = null) => ({ $push: { reviewHistory: { decision, reason, by: session.actorId, at: now } } });
  if (decision === "approve") {
    if (a.verificationStatus !== "pending" || !readyForReview(a.role, a.documents, a.verificationDetails))
      throw new AppError("This account has not sent every required detail and document for review yet", 409);
    const checklist = CHECKLIST(a.role, basedOf(a.role, a.verificationDetails));
    const needed = checklist.map((c) => c.key);
    const missing = needed.filter((k) => !checks.includes(k));
    if (missing.length) throw new AppError(`Confirm every check before approving: ${checklist.filter((c) => missing.includes(c.key)).map((c) => c.label).join("; ")}`);
    await Actor.updateOne({ actorId }, { $set: { verified: true, verifiedAt: new Date(), verificationStatus: "verified", rejectReason: null, verificationChecks: needed, ...reviewed }, ...log("approve") });
    return { actorId, status: "verified" };
  }
  if (decision === "reject") {
    const r = String(reason || "").trim();
    if (!r) throw new AppError("Give the reason for the rejection. The account holder will see it.");
    await Actor.updateOne({ actorId }, { $set: { verified: false, verifiedAt: null, verificationStatus: "rejected", rejectReason: r.slice(0, 500), verificationChecks: [], ...reviewed }, ...log("reject", r.slice(0, 500)) });
    return { actorId, status: "rejected" };
  }
  throw new AppError("Decision must be approve or reject");
}

/** A verification document, for its owner or an administrator. */
export async function documentFor(hash, session) {
  await connectDB();
  const owner = await Actor.findOne({ "documents.hash": hash }, { actorId: 1 }).lean();
  if (!owner) throw new AppError("Document not found", 404);
  if (session.role !== "admin" && session.actorId !== owner.actorId)
    throw new AppError("Only the account holder and administrators can open verification documents", 403);
  return Evidence.findOne({ hash }).lean();
}

/** Administrator's list: accounts waiting for review, and accounts still missing something. */
export async function verificationQueue() {
  await connectDB();
  const accounts = await Actor.find({ verified: { $ne: true }, role: { $ne: "admin" } },
    { _id: 0, actorId: 1, name: 1, role: 1, createdAt: 1, verificationStatus: 1, rejectReason: 1, documents: 1, verificationDetails: 1, reviewHistory: 1 }).sort({ createdAt: -1 }).lean();
  const shaped = accounts.map((a) => ({
    actorId: a.actorId, name: a.name, role: a.role, createdAt: a.createdAt, rejectReason: a.rejectReason,
    // Accounts sent for review under the old rules (one CNIC file, no details) wait until they add what is now required.
    status: statusOf(a) === "pending" && !readyForReview(a.role, a.documents, a.verificationDetails) ? "unverified" : statusOf(a), based: basedOf(a.role, a.verificationDetails),
    required: requiredDocs(a.role, basedOf(a.role, a.verificationDetails)), fields: DETAIL_FIELDS(a.role, basedOf(a.role, a.verificationDetails)), checklist: CHECKLIST(a.role, basedOf(a.role, a.verificationDetails)),
    details: a.verificationDetails || {}, documents: (a.documents || []).map(docView),
    earlierRejections: (a.reviewHistory || []).filter((h) => h.decision === "reject").map(({ reason, by, at }) => ({ reason, by, at })).reverse(),
  }));
  // Only accounts that have sent everything are listed; the rest are counted, not shown.
  const rest = shaped.filter((a) => a.status !== "pending");
  return {
    pending: shaped.filter((a) => a.status === "pending"),
    notReady: { rejected: rest.filter((a) => a.status === "rejected").length, incomplete: rest.filter((a) => a.status !== "rejected").length },
  };
}

/**
 * Administrator's list of verified accounts: the total, the count per role and the most
 * recent approvals. Accounts verified before document checks existed have no reviewer.
 */
export async function verifiedAccounts(limit = 25) {
  await connectDB();
  const filter = { verified: true, role: { $nin: ["admin", "platform"] } };
  const [total, perRole, recent] = await Promise.all([
    Actor.countDocuments(filter),
    Actor.aggregate([{ $match: filter }, { $group: { _id: "$role", n: { $sum: 1 } } }]),
    Actor.find(filter, { _id: 0, actorId: 1, name: 1, role: 1, verifiedAt: 1, reviewedBy: 1, verificationDetails: 1 })
      .sort({ verifiedAt: -1, createdAt: -1 }).limit(limit).lean(),
  ]);
  return {
    total,
    byRole: Object.fromEntries(perRole.map((r) => [r._id, r.n])),
    // Only what the list shows; the identity and tax numbers stay out.
    recent: recent.map((a) => ({ actorId: a.actorId, name: a.name, role: a.role, verifiedAt: a.verifiedAt, reviewedBy: a.reviewedBy,
      registeredIn: basedOf(a.role, a.verificationDetails) === "abroad" ? a.verificationDetails.country : null })),
  };
}

/**
 * Every rejection on record, newest first, with where each account stands now. A rejection
 * stays listed after the account corrects and sends again.
 */
export async function rejectedAccounts(limit = 25) {
  await connectDB();
  const match = { role: { $nin: ["admin", "platform"] }, "reviewHistory.decision": "reject" };
  const [counts] = await Actor.aggregate([
    { $match: match },
    { $project: { status: "$verificationStatus", n: { $size: { $filter: { input: "$reviewHistory", cond: { $eq: ["$$this.decision", "reject"] } } } } } },
    { $group: { _id: null, total: { $sum: "$n" }, accounts: { $sum: 1 }, waiting: { $sum: { $cond: [{ $eq: ["$status", "rejected"] }, 1, 0] } } } },
  ]);
  const recent = await Actor.aggregate([
    { $match: match },
    { $unwind: "$reviewHistory" },
    { $match: { "reviewHistory.decision": "reject" } },
    { $sort: { "reviewHistory.at": -1 } },
    { $limit: limit },
    { $project: { _id: 0, actorId: 1, name: 1, role: 1, verified: 1, verificationStatus: 1, reason: "$reviewHistory.reason", reviewedBy: "$reviewHistory.by", reviewedAt: "$reviewHistory.at" } },
  ]);
  return {
    total: counts?.total || 0, accounts: counts?.accounts || 0, waiting: counts?.waiting || 0,
    recent: recent.map(({ verified, verificationStatus, ...r }) => ({ ...r, now: statusOf({ verified, verificationStatus }) })),
  };
}
