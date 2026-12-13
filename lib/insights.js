// Pure functions behind the dashboards, batch and profile pages: score bands,
// score history, a batch's journey, conversion yields and the activity feed.
// No database access, so each is unit-tested (tests/unit/insights.test.js).
import { STAGES } from "./stages.js";

// Score bands from the SRS (Module 4): 85 and above, 60 to 84, below 60.
export const BANDS = [
  { key: "high", min: 85, label: "Highly Reliable" },
  { key: "consistent", min: 60, label: "Consistent" },
  { key: "review", min: 0, label: "Needs Review" },
];
export function band(score) {
  if (score == null) return { key: "none", label: "No score yet" };
  return BANDS.find((b) => score >= b.min);
}

const AT = ["At the farm", "At the textile mill", "At the manufacturer", "At the importer"];
const STOPPED = ["the farm", "the textile mill", "the manufacturer", "the importer"];

// The four segments of a batch's journey and a one-line description.
// stageEntries: the batch's stage entries; status: the batch's status.
export function journey(stageEntries, status) {
  const by = Object.fromEntries(stageEntries.map((e) => [e.stage, e]));
  const segments = STAGES.map((_, i) => (by[i] ? (by[i].passed ? "done" : "failed") : "waiting"));
  const failedAt = segments.indexOf("failed");
  const last = Math.max(-1, ...stageEntries.map((e) => e.stage));
  let text;
  if (failedAt === STAGES.length - 1) text = "Receipt mismatch";
  else if (failedAt === 0) text = "Stopped at the farm";
  else if (failedAt > 0) text = `Blocked at ${STOPPED[failedAt]}`;
  else if (status === "complete" || last === STAGES.length - 1) text = "Reached the importer";
  else text = last < 0 ? "Not recorded" : AT[last + 1] || AT[last];
  return { segments, text, failedAt };
}

// Output divided by input for an entry, given the previous stage's entry.
// Measured from what arrived (FR7.4) when the receiver recorded it, else from what was sent.
export const yieldOf = (entry, prev) => { const base = entry.receivedKg ?? prev?.quantityKg; return base > 0 ? entry.quantityKg / base : null; };

// Average conversion yield over the latest `limit` entries that have a previous stage.
export function averageYield(pairs, limit = 12) {
  const ys = pairs.slice(0, limit).map(([e, p]) => yieldOf(e, p)).filter((y) => y != null);
  if (!ys.length) return null;
  return { value: ys.reduce((a, b) => a + b, 0) / ys.length, count: ys.length };
}

// Relative time in plain words.
export function ago(date, now = new Date()) {
  const s = Math.max(0, Math.round((now - new Date(date)) / 1000));
  if (s < 60) return "just now";
  const m = Math.round(s / 60); if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60); if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24); if (d < 30) return d === 1 ? "1 day ago" : `${d} days ago`;
  return new Date(date).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

const failText = (e) => (e.checks || []).filter((c) => !c.passed).map((c) => c.detail).join("; ");

/**
 * Activity for one actor, newest first.
 * me:       actorId
 * entries:  every ledger entry (stage and event) of the batches the actor took part in
 * names:    { actorId: name }
 * Returns [{ at, tone: "good" | "bad" | "info", title, detail, batchId }]
 */
export function activityFeed(me, entries, names = {}, limit = 6) {
  const name = (id) => names[id] || id;
  const byBatch = {};
  for (const e of entries) (byBatch[e.batchId] ||= []).push(e);
  const items = [];
  for (const [batchId, list] of Object.entries(byBatch)) {
    const stage = list.filter((e) => !e.event);
    const mine = stage.find((e) => e.actorId === me);
    for (const e of list) {
      if (e.event) {
        const ev = e.event;
        if (ev.type === "dispute_filed" && (ev.against === me || e.actorId === me))
          items.push({ at: e.timestamp, tone: "bad", batchId, title: e.actorId === me ? `You filed dispute ${ev.disputeId}` : `Dispute ${ev.disputeId} filed against you`, detail: `${batchId}, by ${name(e.actorId)}` });
        else if (ev.type === "dispute_resolved" && mine)
          items.push({ at: e.timestamp, tone: ev.outcome === "upheld" ? "bad" : "good", batchId, title: `Dispute ${ev.disputeId} ${ev.outcome}`, detail: `${batchId}, resolved by ${ev.method === "lab" ? "laboratory report" : ev.method}` });
        continue;
      }
      if (e.actorId === me) {
        if (e.mismatchAgainst) items.push({ at: e.timestamp, tone: "bad", batchId, title: `Receipt recorded, mismatch raised against ${name(e.mismatchAgainst)}`, detail: `${batchId}, ${failText(e)}` });
        else if (!e.passed) items.push({ at: e.timestamp, tone: "bad", batchId, title: e.correctionOf != null ? "Correction blocked, not sent" : e.stage === 0 ? "Lot blocked, not sent" : "Entry blocked, not sent", detail: `${batchId}, ${failText(e)}` });
        else if (e.correctionOf != null) items.push({ at: e.timestamp, tone: "good", batchId, title: `Correction passed${e.receiverId ? ` and sent to ${name(e.receiverId)}` : ""}`, detail: `${batchId}, replaces blocked entry ${e.correctionOf}` });
        else if (e.receiverId) items.push({ at: e.timestamp, tone: "good", batchId, title: `${e.stage === 0 ? "Lot registered" : "Recorded"} and sent to ${name(e.receiverId)}`, detail: `${batchId}, grade ${e.grade}, ${fmtKg(e.quantityKg)}` });
        else if (e.stage === STAGES.length - 1) items.push({ at: e.timestamp, tone: "good", batchId, title: "Receipt recorded, chain complete", detail: `${batchId}, grade ${e.grade}, ${fmtKg(e.quantityKg)}` });
        // Entries recorded before batches were sent to a named receiver have none.
        else items.push({ at: e.timestamp, tone: "good", batchId, title: `${e.stage === 0 ? "Lot registered" : "Recorded"}, no receiver named`, detail: `${batchId}, grade ${e.grade}, ${fmtKg(e.quantityKg)}` });
      } else if (mine && e.stage > mine.stage) {
        const label = STAGES[e.stage].label.toLowerCase();
        if (e.mismatchAgainst) items.push({ at: e.timestamp, tone: "bad", batchId, title: e.mismatchAgainst === me ? "Receipt mismatch raised against you" : `Receipt mismatch raised against ${name(e.mismatchAgainst)}`, detail: `${batchId}, ${failText(e)}` });
        else if (!e.passed) items.push({ at: e.timestamp, tone: "bad", batchId, title: `Blocked at the ${label}`, detail: `${batchId}, ${failText(e)}` });
        else if (e.stage === mine.stage + 1) items.push({ at: e.timestamp, tone: "good", batchId, title: `Received by ${name(e.actorId)}`, detail: `${batchId}, grade ${e.grade}, ${fmtKg(e.quantityKg)}` });
        else if (e.stage === STAGES.length - 1) items.push({ at: e.timestamp, tone: "info", batchId, title: "Reached the importer", detail: `${batchId}, received by ${name(e.actorId)}` });
      } else if (e.receiverId === me) {
        items.push({ at: e.timestamp, tone: e.passed ? "info" : "bad", batchId, title: e.passed ? `Sent to you by ${name(e.actorId)}` : `Blocked before it reached you`, detail: `${batchId}, grade ${e.grade}, ${fmtKg(e.quantityKg)}` });
      }
    }
  }
  return items.sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, limit);
}

export const fmtKg = (n) => `${Number(n).toLocaleString("en-US", { maximumFractionDigits: 2 })} kg`;
