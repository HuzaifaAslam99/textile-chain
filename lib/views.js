// Data for the dashboards, the batch list and the actor profile. Every function
// returns plain JSON (no ObjectIds or Dates), so it can go straight to client
// components. The rules themselves live in certificate.js, rules.js and insights.js.
import { connectDB } from "./db.js";
import { Actor, Batch, LedgerEntry, Certificate, Dispute } from "./models.js";
import { verifyChain } from "./ledger.js";
import { STAGES, stageForRole } from "./stages.js";
import { certificateStatus, shouldIssue } from "./certificate.js";
import { effectiveStatus } from "./disputes.js";
import { honestyScores, receiversFor } from "./services.js";
import { band, journey, averageYield, activityFeed, ago } from "./insights.js";
import { getSettings } from "./platform.js";
import { scoreEvents, scoreChangesFor, currentPrior } from "./reliability.js";
import { scoreTrail } from "./score.js";
import { correctionTarget } from "./corrections.js";
import { statusOf } from "./documents.js";

const plain = (v) => JSON.parse(JSON.stringify(v));
const NO_ID = { _id: 0, __v: 0 };

async function namesOf(ids) {
  const docs = await Actor.find({ actorId: { $in: [...new Set(ids)] } }, { _id: 0, actorId: 1, name: 1, role: 1, verified: 1 }).lean();
  return Object.fromEntries(docs.map((a) => [a.actorId, a]));
}

/**
 * Certificate status and chain check for many batches at once, without the
 * side effects of certificateFor() (nothing is issued or revoked here).
 * Two rounds of queries in total, whatever the number of batches.
 * Returns { out: { batchId: summary }, people, scores }
 */
async function summarize(batchIds) {
  if (!batchIds.length) return { out: {}, people: {}, scores: {}, entries: [] };
  const [batches, entries, certs, disputes] = await Promise.all([
    Batch.find({ batchId: { $in: batchIds } }, NO_ID).lean(),
    LedgerEntry.find({ batchId: { $in: batchIds } }, NO_ID).sort({ batchId: 1, seq: 1 }).lean(),
    Certificate.find({ batchId: { $in: batchIds } }, NO_ID).lean(),
    Dispute.find({ batchId: { $in: batchIds } }, NO_ID).lean(),
  ]);
  const actorIds = [...new Set(entries.map((e) => e.actorId))];
  const [docs, scores] = await Promise.all([
    Actor.find({ actorId: { $in: actorIds } }, { _id: 0, actorId: 1, name: 1, role: 1, verified: 1, publicKey: 1 }).lean(),
    honestyScores(actorIds),
  ]);
  const people = Object.fromEntries(docs.map((a) => [a.actorId, a]));
  const keys = Object.fromEntries(docs.map((a) => [a.actorId, a.publicKey]));
  const byBatch = {};
  for (const e of entries) (byBatch[e.batchId] ||= []).push(e);
  const settings = await getSettings();
  const now = new Date();
  const out = {};
  for (const b of batches) {
    const list = byBatch[b.batchId] || [];
    const stageEntries = list.filter((e) => !e.event);
    const chain = verifyChain(list, keys);
    const actors = Object.fromEntries(stageEntries.map((e) => [e.actorId, { name: people[e.actorId]?.name, verified: Boolean(people[e.actorId]?.verified), score: scores[e.actorId]?.score ?? null }]));
    let certificate = certs.find((c) => c.batchId === b.batchId) || null;
    if (!certificate && shouldIssue(stageEntries)) certificate = { pending: true };
    const ds = disputes.filter((d) => d.batchId === b.batchId).map((d) => ({ ...d, status: effectiveStatus(d, now) }));
    const r = certificateStatus({ certificate, chain, batch: b, stageEntries, actors, disputes: ds, minScore: settings.minScore });
    out[b.batchId] = {
      batchId: b.batchId, status: b.status, createdAt: b.createdAt, createdBy: b.createdBy, receiverId: b.receiverId ?? null,
      certStatus: r.revokeNow ? "revoked" : r.status, intact: chain.valid, entries: list.length, brokenAt: chain.brokenAt,
      stageEntries: stageEntries.map(({ seq, stage, actorId, grade, quantityKg, receivedKg, defectRate, gsm, passed, receiverId, timestamp, checks, mismatchAgainst, correctionOf }) => ({ seq, stage, actorId, grade, quantityKg, receivedKg: receivedKg ?? null, defectRate, gsm, passed, receiverId, timestamp, checks, mismatchAgainst: mismatchAgainst ?? null, correctionOf: correctionOf ?? null })),
      openDisputes: ds.filter((d) => d.status !== "resolved").length,
      journey: journey(stageEntries, b.status),
    };
  }
  for (const p of Object.values(people)) delete p.publicKey;
  return { out, people, scores, entries };
}
export const batchSummaries = async (batchIds) => (await summarize(batchIds)).out;

// Reliability score, band, history and latest change for one actor (one round of queries).
// Module 4 for one actor: the score on its profile, and how it got there. The
// history is the score_change entries in the platform ledger (FE-6); an actor
// with none yet is shown the score after each of its records instead.
async function reliability(actorId) {
  const [scores, events, changes, settings] = await Promise.all([
    honestyScores([actorId]), scoreEvents([actorId]), scoreChangesFor(actorId), getSettings(),
  ]);
  const score = scores[actorId] || null;
  let history;
  if (changes.length) {
    history = changes.map((c) => ({ at: c.timestamp, score: c.event.to, from: c.event.from, passed: c.event.from == null || c.event.to >= c.event.from,
      reason: c.event.reason, batchId: c.event.batchId, seq: c.seq, hash: c.hash, recorded: true }));
  } else {
    const prior = await currentPrior();
    history = scoreTrail(events[actorId] || [], { ...settings.score, prior }).map((e) => ({ at: e.at, score: e.score, passed: e.good, batchId: e.batchId, kind: e.kind }));
  }
  const change = history.length >= 2 ? history.at(-1).score - history.at(-2).score : null;
  const previous = history.length >= 2 ? history.at(-2).score : null;
  const mismatches = (events[actorId] || []).filter((e) => e.kind === "mismatch");
  return { score, band: band(score?.score ?? null), history, change, previous, mismatches, recorded: changes.length > 0, settings };
}

// Score, band, lots and failures of the actors in `ids`, for supplier tables.
async function supplierRows(ids, sentTo) {
  if (!ids.length) return [];
  const [scores, people, counts] = await Promise.all([
    honestyScores(ids), namesOf(ids),
    LedgerEntry.aggregate([{ $match: { actorId: { $in: ids }, event: null, receiverId: sentTo } },
      { $group: { _id: "$actorId", sent: { $sum: { $cond: ["$passed", 1, 0] } }, kg: { $sum: { $cond: ["$passed", "$quantityKg", 0] } }, blocked: { $sum: { $cond: ["$passed", 0, 1] } } } }]),
  ]);
  const c = Object.fromEntries(counts.map((x) => [x._id, x]));
  return ids.map((id) => {
    const s = scores[id];
    return { actorId: id, name: people[id]?.name || id, verified: Boolean(people[id]?.verified), sent: c[id]?.sent || 0, kg: c[id]?.kg || 0,
      blockedToYou: c[id]?.blocked || 0, total: s?.total || 0, failed: s?.failed || 0, firstTime: s?.total ? Math.round((s.passed / s.total) * 100) : null,
      score: s?.score ?? null, band: band(s?.score ?? null) };
  }).sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
}

// Recorded score changes as activity items (Module 4 FE-6).
const scoreItems = (rel) => (rel.recorded ? rel.history.slice(-6).map((h) => ({
  at: h.at, tone: h.from == null || h.score >= h.from ? "good" : "bad", batchId: h.batchId || null,
  title: h.from == null ? `Score recorded: ${h.score}` : `Score ${h.from} to ${h.score}`, detail: h.reason, kind: "score",
})) : []);

/** Everything a role dashboard shows. `selected` is the batch picked to record.
 *  About four rounds of queries, each round run in parallel. */
export async function dashboardData(session, selected, correct) {
  await connectDB();
  const me = session.actorId;
  const myStage = stageForRole(session.role);

  // Round 1: the actor's score, the batches it took part in, batches addressed to it, its waiting list.
  const [rel, myBatchIds, addressed, waitingBatches, receivers] = await Promise.all([
    reliability(me),
    LedgerEntry.distinct("batchId", { actorId: me, event: null }),
    LedgerEntry.find({ receiverId: me, event: null }, NO_ID).sort({ timestamp: -1 }).lean(),
    myStage === 0 ? [] : Batch.find({ nextStage: myStage, status: "in_progress", $or: [{ receiverId: me }, { receiverId: null }] }, NO_ID).sort({ updatedAt: -1 }).lean(),
    receiversFor(myStage, me),
  ]);
  const supplierIds = myStage > 0 ? [...new Set(addressed.filter((e) => e.stage === myStage - 1).map((e) => e.actorId))] : [];
  const relatedIds = [...new Set([...myBatchIds, ...addressed.map((e) => e.batchId), ...waitingBatches.map((b) => b.batchId)])];

  // Round 2 (and 3 inside summarize): every entry of those batches, their status, and the suppliers.
  const [sum, suppliers] = await Promise.all([summarize(relatedIds), supplierRows(supplierIds, me)]);
  const summaries = sum.out;
  const allEntries = sum.entries || [];
  const extraIds = [...allEntries.map((e) => e.receiverId), ...allEntries.map((e) => e.event?.against)].filter((id) => id && !sum.people[id]);
  const people = { ...sum.people, ...(extraIds.length ? await namesOf(extraIds) : {}) };
  const names = Object.fromEntries(Object.entries(people).map(([id, a]) => [id, a.name]));

  // Waiting list, with what the previous stage recorded (its latest accepted entry).
  const prevOf = (batchId, stage = myStage) => allEntries.filter((e) => e.batchId === batchId && !e.event && e.stage === stage - 1 && e.passed).pop();
  const waiting = waitingBatches.map((b) => {
    const prev = prevOf(b.batchId);
    return { batchId: b.batchId, prev: prev ? { actorId: prev.actorId, name: names[prev.actorId] || prev.actorId, grade: prev.grade, quantityKg: prev.quantityKg, gsm: prev.gsm, defectRate: prev.defectRate, timestamp: prev.timestamp } : null };
  });
  const current = waiting.find((w) => w.batchId === selected) || waiting[0] || null;

  // FR10.3: this actor's blocked entries it can still correct.
  const corrections = [];
  for (const id of myBatchIds) {
    const s = summaries[id];
    if (s?.status !== "blocked") continue;
    const list = allEntries.filter((e) => e.batchId === id && !e.event);
    const target = correctionTarget({ status: "blocked", nextStage: list.at(-1)?.stage }, list, me);
    if (!target) continue;
    const prev = target.stage > 0 ? prevOf(id, target.stage) : null;
    corrections.push({ batchId: id, seq: target.seq, stage: target.stage, timestamp: target.timestamp,
      values: { grade: target.grade, quantityKg: target.quantityKg, receivedKg: target.receivedKg ?? null, defectRate: target.defectRate, gsm: target.gsm },
      failed: (target.checks || []).filter((c) => !c.passed && !c.rule.startsWith("receipt_")).map((c) => c.detail),
      prev: prev ? { actorId: prev.actorId, name: names[prev.actorId] || prev.actorId, grade: prev.grade, quantityKg: prev.quantityKg, gsm: prev.gsm, defectRate: prev.defectRate } : null });
  }
  const correcting = corrections.find((c) => c.batchId === correct) || null;

  // This actor's own entries, newest first, with their batch's journey and status.
  const stageOf = {}; // latest accepted entry of each stage of each batch
  for (const e of allEntries) if (!e.event && e.passed) stageOf[`${e.batchId}:${e.stage}`] = e;
  const allMine = allEntries.filter((e) => e.actorId === me && !e.event).sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  // FR10.3: a correction replaces the blocked entry it corrects, so counts, kilograms and the
  // table use each batch's current entry for this stage. The score still counts both.
  const latestOf = {};
  for (const e of [...allMine].reverse()) latestOf[`${e.batchId}:${e.stage}`] = e;
  const mine = allMine.filter((e) => latestOf[`${e.batchId}:${e.stage}`] === e);
  const rows = mine.map((e) => {
    const s = summaries[e.batchId];
    const prev = stageOf[`${e.batchId}:${e.stage - 1}`];
    return { batchId: e.batchId, seq: e.seq, correctionOf: e.correctionOf ?? null, receivedKg: e.receivedKg ?? null, timestamp: e.timestamp, grade: e.grade, quantityKg: e.quantityKg, defectRate: e.defectRate, gsm: e.gsm,
      passed: e.passed || (e.stage === STAGES.length - 1 && Boolean(e.mismatchAgainst)),
      mismatchAgainst: e.mismatchAgainst ?? null, mismatchName: e.mismatchAgainst ? names[e.mismatchAgainst] || e.mismatchAgainst : null,
      receiverId: e.receiverId, receiverName: names[e.receiverId] || e.receiverId, fromName: prev ? names[prev.actorId] || prev.actorId : null,
      yield: prev ? e.quantityKg / (e.receivedKg ?? prev.quantityKg) : null, journey: s?.journey, batchStatus: s?.status, certStatus: s?.certStatus, intact: s?.intact, entries: s?.entries,
      origin: s ? names[s.stageEntries[0]?.actorId] : null };
  });

  // Yields over this actor's latest entries.
  const pairs = mine.map((e) => [e, stageOf[`${e.batchId}:${e.stage - 1}`]]).filter(([, p]) => p);
  const yieldAvg = myStage > 0 ? averageYield(pairs) : null;

  // Farmer: where the cotton went.
  const destinations = {};
  for (const e of mine.filter((x) => x.passed && x.receiverId)) {
    const d = (destinations[e.receiverId] ||= { actorId: e.receiverId, name: names[e.receiverId] || e.receiverId, kg: 0, lots: 0, received: 0 });
    d.kg += e.quantityKg; d.lots += 1;
    if (stageOf[`${e.batchId}:${e.stage + 1}`]) d.received += 1;
  }
  const notSentKg = mine.filter((e) => !e.passed).reduce((a, e) => a + e.quantityKg, 0);

  // Importer: batches blocked on their way here.
  const blockedToMe = addressed.filter((e) => !e.passed).map((e) => ({ batchId: e.batchId, actorId: e.actorId, name: names[e.actorId] || e.actorId, stage: e.stage, timestamp: e.timestamp, reason: (e.checks || []).filter((c) => !c.passed).map((c) => c.detail).join("; ") }));

  const counts = { lots: rows.length, kg: mine.reduce((a, e) => a + e.quantityKg, 0), complete: 0, progress: 0, blockedHere: 0, blockedLater: 0 };
  for (const r of rows) {
    if (!r.passed) counts.blockedHere += 1;
    else if (r.batchStatus === "blocked") counts.blockedLater += 1;
    else if (r.batchStatus === "complete") counts.complete += 1;
    else counts.progress += 1;
  }
  const certCounts = { cleared: 0, clearedKg: 0, notRecommended: 0, invalid: 0 };
  for (const r of rows) {
    if (r.certStatus === "cleared") { certCounts.cleared += 1; certCounts.clearedKg += r.quantityKg; }
    else if (["not_recommended", "disputed"].includes(r.certStatus)) certCounts.notRecommended += 1;
    if (r.intact === false) certCounts.invalid += 1;
  }

  return plain({
    myStage, score: rel.score, band: rel.band, change: rel.change, previous: rel.previous, history: rel.history.slice(-30),
    waiting, current, corrections, correcting, receivers, rows, yieldAvg, yieldRange: myStage > 0 ? rel.settings.yieldRange[myStage] : null, rules: rel.settings,
    destinations: Object.values(destinations).sort((a, b) => b.kg - a.kg), notSentKg, suppliers, blockedToMe, counts, certCounts,
    activity: [...activityFeed(me, allEntries, names, 8), ...scoreItems(rel)].sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 6),
  });
}

/** The reliability profile of one actor (Module 4). Two to three rounds of queries. */
export async function actorProfile(actorId) {
  await connectDB();
  const [actor, rel, entries, filed] = await Promise.all([
    Actor.findOne({ actorId }, { _id: 0, actorId: 1, name: 1, role: 1, verified: 1, verifiedAt: 1, createdAt: 1, verificationStatus: 1, scoreUpdatedAt: 1 }).lean(),
    reliability(actorId),
    LedgerEntry.find({ actorId, event: null }, NO_ID).sort({ timestamp: -1 }).lean(),
    Dispute.find({ $or: [{ against: actorId }, { filedBy: actorId }] }, { _id: 0, disputeId: 1, batchId: 1, filedBy: 1, against: 1, status: 1, outcome: 1, filedAt: 1, resolvedAt: 1, reason: 1 }).sort({ filedAt: -1 }).lean(),
  ]);
  if (!actor) return null;
  const [summaries, people] = await Promise.all([
    batchSummaries([...new Set(entries.map((e) => e.batchId))]),
    filed.length ? namesOf([...filed.map((d) => d.filedBy), ...filed.map((d) => d.against)]) : {},
  ]);
  const byRule = {};
  // Receipt checks judge the sender, not the actor who recorded them, so they are left out here.
  for (const e of entries) for (const c of (e.checks || []).filter((x) => !x.rule.startsWith("receipt_"))) {
    const r = (byRule[c.rule] ||= { rule: c.rule, run: 0, failed: 0 });
    r.run += 1; if (!c.passed) r.failed += 1;
  }
  return plain({
    actor: { ...actor, status: statusOf(actor) }, score: rel.score, band: rel.band, change: rel.change, history: rel.history,
    recorded: rel.recorded, params: rel.settings.score,
    rules: Object.values(byRule),
    receiptMismatches: rel.mismatches.length,
    entries: entries.map((e) => ({ batchId: e.batchId, seq: e.seq, stage: e.stage, timestamp: e.timestamp, grade: e.grade, quantityKg: e.quantityKg, receivedKg: e.receivedKg ?? null, defectRate: e.defectRate, gsm: e.gsm,
      passed: e.passed || (e.stage === STAGES.length - 1 && Boolean(e.mismatchAgainst)), mismatchAgainst: e.mismatchAgainst ?? null, correctionOf: e.correctionOf ?? null,
      failed: (e.checks || []).filter((c) => !c.passed && !c.rule.startsWith("receipt_")).map((c) => c.detail),
      mismatchDetail: (e.checks || []).filter((c) => !c.passed && c.rule.startsWith("receipt_")).map((c) => c.detail), journey: summaries[e.batchId]?.journey, certStatus: summaries[e.batchId]?.certStatus, batchStatus: summaries[e.batchId]?.status })),
    disputes: filed.map((d) => ({ ...d, status: effectiveStatus(d), filedByName: people[d.filedBy]?.name || d.filedBy, againstName: people[d.against]?.name || d.against })),
  });
}

/** Every batch, filtered, with its chain of actors, journey and payment status. */
export async function batchesOverview({ q = "", status = "" }) {
  await connectDB();
  const filter = {};
  if (status) filter.status = status;
  if (q) {
    const safe = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const byActor = await LedgerEntry.distinct("batchId", { actorId: new RegExp(safe, "i"), event: null });
    filter.$or = [{ batchId: new RegExp(safe, "i") }, { batchId: { $in: byActor } }];
  }
  const [batches, totals] = await Promise.all([
    Batch.find(filter, { _id: 0, batchId: 1 }).sort({ updatedAt: -1 }).limit(100).lean(),
    Batch.aggregate([{ $group: { _id: "$status", n: { $sum: 1 } } }]),
  ]);
  const { out, people, scores } = await summarize(batches.map((b) => b.batchId));
  const rows = batches.map((b) => out[b.batchId]).filter(Boolean);
  const ids = Object.keys(people);
  return plain({
    rows,
    actors: Object.fromEntries(ids.map((id) => [id, { name: people[id]?.name || id, score: scores[id]?.score ?? null, band: band(scores[id]?.score ?? null) }])),
    totals: Object.fromEntries(totals.map((t) => [t._id, t.n])),
    shown: { intact: rows.filter((r) => r.intact).length, cleared: rows.filter((r) => r.certStatus === "cleared").length },
  });
}
