// Module 4 on the database: gathers the records that count for each actor, keeps
// the score on the actor's profile (FE-1) and writes every change to the
// platform ledger (FE-6). The formula itself is in lib/score.js.
import { connectDB } from "./db.js";
import { Actor, LedgerEntry, Dispute } from "./models.js";
import { STAGES } from "./stages.js";
import { computeScore, populationPrior, changeReason } from "./score.js";
import { band } from "./insights.js";
import { getSettings, appendSystemEvent, PLATFORM_ID, SYSTEM_CHAIN } from "./platform.js";

const LAST = STAGES.length - 1;
// A receipt that found a mismatch is an honest record for the receiver
// (receipts from before the receipt rules had passed: false).
const isGood = (e) => Boolean(e.passed || (e.stage === LAST && e.mismatchAgainst));

/** Every record that counts for each actor, oldest first: { actorId: [{ at, good, kind, batchId }] } */
export async function scoreEvents(actorIds) {
  await connectDB();
  const [own, mismatches, upheld] = await Promise.all([
    LedgerEntry.find({ actorId: { $in: actorIds }, event: null }, { _id: 0, actorId: 1, batchId: 1, timestamp: 1, passed: 1, stage: 1, mismatchAgainst: 1, correctionOf: 1 }).lean(),
    LedgerEntry.find({ mismatchAgainst: { $in: actorIds }, event: null }, { _id: 0, actorId: 1, batchId: 1, timestamp: 1, mismatchAgainst: 1 }).lean(),
    Dispute.find({ against: { $in: actorIds }, status: "resolved", outcome: "upheld" }, { _id: 0, against: 1, batchId: 1, resolvedAt: 1, disputeId: 1 }).lean(),
  ]);
  const out = Object.fromEntries(actorIds.map((id) => [id, []]));
  for (const e of own) out[e.actorId]?.push({ at: e.timestamp, good: isGood(e), kind: e.correctionOf != null ? "correction" : "entry", batchId: e.batchId });
  for (const m of mismatches) out[m.mismatchAgainst]?.push({ at: m.timestamp, good: false, kind: "mismatch", batchId: m.batchId, by: m.actorId });
  for (const d of upheld) out[d.against]?.push({ at: new Date(d.resolvedAt).toISOString(), good: false, kind: "dispute", batchId: d.batchId, disputeId: d.disputeId });
  for (const list of Object.values(out)) list.sort((a, b) => String(a.at).localeCompare(String(b.at)));
  return out;
}

/** FE-3: the pass rate across every actor, the starting point for a new actor. */
export async function currentPrior() {
  await connectDB();
  const [entries, mismatches, upheld] = await Promise.all([
    LedgerEntry.aggregate([{ $match: { event: null, stage: { $ne: null } } }, { $group: { _id: null, total: { $sum: 1 },
      good: { $sum: { $cond: [{ $or: ["$passed", { $and: [{ $eq: ["$stage", LAST] }, { $gt: [{ $ifNull: ["$mismatchAgainst", null] }, null] }] }] }, 1, 0] } } } }]),
    LedgerEntry.countDocuments({ event: null, mismatchAgainst: { $ne: null } }),
    Dispute.countDocuments({ status: "resolved", outcome: "upheld" }),
  ]);
  const e = entries[0] || { total: 0, good: 0 };
  return populationPrior(e.good, e.total + mismatches + upheld);
}

const paramsFrom = (settings, prior) => ({ ...settings.score, prior });

/**
 * Score and counts for each actor. The score is the one kept on the profile (FE-1);
 * an actor whose score has never been recorded is scored now, from its records.
 */
export async function honestyScores(actorIds) {
  if (!actorIds?.length) return {};
  await connectDB();
  const [events, actors, settings] = await Promise.all([
    scoreEvents(actorIds),
    Actor.find({ actorId: { $in: actorIds } }, { _id: 0, actorId: 1, score: 1 }).lean(),
    getSettings(),
  ]);
  const needLive = actors.some((a) => a.score == null);
  const prior = needLive ? await currentPrior() : null;
  const out = {};
  for (const a of actors) {
    const list = events[a.actorId] || [];
    const passed = list.filter((e) => e.good).length;
    const score = a.score ?? computeScore(list, paramsFrom(settings, prior));
    out[a.actorId] = {
      total: list.length, passed, failed: list.length - passed,
      upheldDisputes: list.filter((e) => e.kind === "dispute").length,
      receiptMismatches: list.filter((e) => e.kind === "mismatch").length,
      score, band: band(score).label, starting: list.length === 0,
    };
  }
  return out;
}

/**
 * Recalculates each actor's score after a record that counts for it. Stores the
 * new score on the profile and, if it moved, writes a signed score_change entry
 * to the platform ledger with the batch and the reason (FE-6).
 * causes: { actorId: { kind, batchId, ...details for the reason } }
 */
export async function refreshScores(causes) {
  const ids = Object.keys(causes);
  if (!ids.length) return [];
  await connectDB();
  const [events, actors, settings, prior] = await Promise.all([
    scoreEvents(ids), Actor.find({ actorId: { $in: ids } }, { _id: 0, actorId: 1, score: 1 }).lean(), getSettings(), currentPrior(),
  ]);
  const changes = [];
  for (const a of actors) {
    const list = events[a.actorId] || [];
    const to = computeScore(list, paramsFrom(settings, prior));
    const from = a.score ?? null;
    if (from === to) continue;
    const cause = causes[a.actorId];
    await appendSystemEvent(PLATFORM_ID, {
      type: "score_change", subject: a.actorId, from, to, batchId: cause.batchId ?? null, cause: cause.kind,
      reason: changeReason(cause), records: list.length, prior: Math.round(prior * 1000) / 1000,
    });
    await Actor.updateOne({ actorId: a.actorId }, { $set: { score: to, scoreUpdatedAt: new Date() } });
    changes.push({ actorId: a.actorId, from, to });
  }
  return changes;
}

/** Score changes recorded for one actor, oldest first, from the platform ledger. */
export async function scoreChangesFor(actorId) {
  await connectDB();
  return LedgerEntry.find({ batchId: SYSTEM_CHAIN, "event.type": "score_change", "event.subject": actorId }, { _id: 0, seq: 1, timestamp: 1, event: 1, hash: 1 })
    .sort({ seq: 1 }).lean();
}
