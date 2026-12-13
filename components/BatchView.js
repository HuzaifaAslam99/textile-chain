import Link from "next/link";
import { STAGES } from "@/lib/stages";
import { RULES } from "@/lib/rules";
import { STATUS_TEXT } from "@/lib/certificate";
import { failureReason } from "@/lib/ledger";
import DisputesPanel from "./DisputesPanel";
import IntegrityCheck from "./IntegrityCheck";
import { currentEntries } from "@/lib/corrections";
import { Chip, kg, day } from "./Viz";

const CERT_TONE = { cleared: "good", not_recommended: "warn", disputed: "warn", revoked: "bad", not_issued: "neutral" };
const EVENT_TEXT = { dispute_filed: "Dispute filed", dispute_response: "Dispute response", dispute_proposal: "Outcome proposed", dispute_resolved: "Dispute resolved" };
const short = (h) => `${h.slice(0, 10)}…${h.slice(-4)}`;
const time = (t) => new Date(t).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

function progressText(batch, entries) {
  const current = currentEntries(entries);
  const failed = current.find((e) => !e.passed && e.stage < STAGES.length - 1);
  const mismatch = entries.some((e) => e.mismatchAgainst || (e.stage === STAGES.length - 1 && !e.passed));
  if (failed) return [`Blocked at the ${STAGES[failed.stage].label.toLowerCase()}`, "bad"];
  if (batch.status === "complete") return mismatch ? ["Complete, with a receipt mismatch", "bad"] : ["Complete, all four stages", "good"];
  return [`In progress, ${current.length} of ${STAGES.length} stages${mismatch ? ", with a receipt mismatch" : ""}`, "warn"];
}

// M1: one batch's ledger, shown as the quantity at each stage, the chain of
// signed entries, its disputes and a recheck of every hash, link and signature.
export default function BatchView({ batch, entries, events, chain, actors, disputes, certificate, status, session, rules = RULES }) {
  const chainActors = [...new Set(entries.map((e) => e.actorId))];
  const name = (id) => actors[id]?.name || id;
  const all = [...entries, ...events].sort((a, b) => a.seq - b.seq);
  const resultOf = Object.fromEntries(chain.results.map((r) => [r.seq, r]));
  const max = Math.max(1, ...entries.map((e) => e.quantityKg));
  const latest = currentEntries(entries); // a corrected entry replaces the blocked one
  const correctedSeqs = new Set(entries.filter((c) => c.correctionOf != null && c.passed).map((c) => c.correctionOf));
  const [progress, tone] = progressText(batch, entries);
  const first = entries[0];

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="kicker">Batch registered by <Link href={`/actors/${batch.createdBy}`}>{name(batch.createdBy)}</Link>{first ? ` on ${day(first.timestamp)}` : ""}</p>
          <h1 className="mono-head">{batch.batchId}</h1>
          <div className="chips">
            <Chip tone={tone}>{progress}</Chip>
            <Chip>{all.length} signed {all.length === 1 ? "entry" : "entries"}</Chip>
            <Chip tone={chain.valid ? "good" : "bad"}>{chain.valid ? "Chain intact" : `Chain broken at entry ${chain.brokenAt}`}</Chip>
            <Chip tone={CERT_TONE[status]}>{STATUS_TEXT[status]}</Chip>
          </div>
        </div>
        <div className="head-actions">
          {certificate && <Link className="btn" href={`/certificate/${batch.batchId}`}>View certificate</Link>}
        </div>
      </header>

      <section className="card">
        <div className="card-head"><h2>Quantity through the chain</h2><span className="muted small">Each step is checked against the stage's allowed yield</span></div>
        <div className="flow">
          {STAGES.map((s, i) => {
            const e = latest.find((x) => x.stage === i);
            const prev = latest.find((x) => x.stage === i - 1);
            const y = e && prev ? e.quantityKg / (e.receivedKg ?? prev.quantityKg) : null;
            const range = rules.yieldRange[i];
            const tol = rules.receiptTolerance.weight;
            const yOk = y == null || (range ? y >= range[0] && y <= range[1] : Math.abs(y - 1) <= tol + 1e-9);
            return (
              <div key={s.key} className={`flow-col ${!e ? "is-empty" : e.passed ? "" : "is-bad"}`}>
                <div className="flow-bar-wrap">
                  {e && <span className="flow-kg">{kg(e.quantityKg)}</span>}
                  <div className="flow-bar" style={{ height: e ? `${Math.max(6, (e.quantityKg / max) * 100)}%` : "6%" }} />
                </div>
                <div className="flow-label">{s.label}</div>
                <div className={`flow-note ${yOk ? "" : "bad-text"}`}>
                  {!e ? (batch.status === "blocked" ? "Not reached" : "Waiting") : i === 0 ? `seed cotton, grade ${e.grade}` : y != null ? (range ? `yield ${y.toFixed(2)}, allowed ${range[0].toFixed(2)} to ${range[1].toFixed(2)}` : `${(y * 100).toFixed(1)}% of what was sent arrived, tolerance ±${tol * 100}%`) : ""}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="card">
        <div className="card-head"><h2>The ledger chain</h2><span className="muted small">Each entry stores the hash of the one before it and is signed by the actor who recorded it</span></div>
        <div className="ledger">
          {all.map((e, i) => {
            const r = resultOf[e.seq];
            const broken = r && !r.ok;
            if (e.event) {
              return (
                <div key={e.seq} className="ledger-step">
                  {i > 0 && <div className={`ledger-link ${broken ? "is-bad" : ""}`} aria-hidden="true" />}
                  <article className={`block block-event ${broken ? "is-broken" : ""}`}>
                    <div className="block-head"><div><div className="block-seq">Entry {e.seq}</div><div className="block-stage">{EVENT_TEXT[e.event.type] || e.event.type}</div></div>{broken ? <Chip tone="bad">Altered</Chip> : <Chip>{e.event.disputeId}</Chip>}</div>
                    <div className="block-actor">{name(e.actorId)}</div>
                    <p className="small muted">{e.event.type === "dispute_filed" ? `Against ${name(e.event.against)}: ${e.event.reason}` : e.event.type === "dispute_resolved" ? `${e.event.outcome === "upheld" ? "Upheld" : "Rejected"} by ${e.event.method === "lab" ? `laboratory report ${e.event.reportNo || ""}` : e.event.method}` : e.event.type === "dispute_proposal" ? `Proposes ${e.event.outcome === "upheld" ? "upheld" : "rejected"}: ${e.event.reason}` : e.event.statement || e.event.reason || ""}</p>
                    {e.event.evidenceHash && <div className="block-hash mono">evidence {short(e.event.evidenceHash)}</div>}
                    <div className="block-foot">
                      <div className="mono">prev {short(e.prevHash)}</div>
                      <div className="mono">hash {short(e.hash)}</div>
                      <div>Signed by {e.actorId}, {time(e.timestamp)}</div>
                    </div>
                  </article>
                </div>
              );
            }
            return (
              <div key={e.seq} className="ledger-step">
                {i > 0 && <div className={`ledger-link ${broken ? "is-bad" : ""}`} aria-hidden="true" />}
                <article className={`block ${broken ? "is-broken" : e.passed ? "" : "is-failed"}`}>
                  <div className="block-head">
                    <div><div className="block-seq">Entry {e.seq}{e.correctionOf != null ? `, corrects entry ${e.correctionOf}` : ""}</div><div className="block-stage">{STAGES[e.stage].label}</div></div>
                    <Chip tone={broken ? "bad" : e.passed ? "good" : correctedSeqs.has(e.seq) ? "warn" : "bad"}>{broken ? "Altered" : e.passed ? "Passed" : e.mismatchAgainst ? "Mismatch" : correctedSeqs.has(e.seq) ? "Blocked, corrected" : "Blocked"}</Chip>
                  </div>
                  <div className="block-actor"><Link href={`/actors/${e.actorId}`}>{name(e.actorId)}</Link></div>
                  <dl className="block-values">
                    <div><dt>Grade</dt><dd>{e.grade}</dd></div>
                    <div><dt>Quantity</dt><dd>{kg(e.quantityKg)}</dd></div>
                    {e.receivedKg != null && <div><dt>Received</dt><dd>{kg(e.receivedKg)}</dd></div>}
                    <div><dt>{e.stage === 0 ? "Trash" : "Defects"}</dt><dd>{e.defectRate}%</dd></div>
                    <div><dt>GSM</dt><dd>{e.gsm ?? "-"}</dd></div>
                  </dl>
                  <ul className="checks">
                    {e.checks.map((c) => <li key={c.rule} className={c.passed ? "check-ok" : "check-bad"}>{c.detail}</li>)}
                  </ul>
                  {broken && <p className="alert alert-bad small">{failureReason(r)}.</p>}
                  {e.mismatchAgainst && !broken && <p className="small bad-text" style={{ margin: 0 }}>Receipt Mismatch raised against {name(e.mismatchAgainst)}. It counts against the sender, not the receiver.</p>}
                  <div className="block-foot">
                    <div className="mono">prev {short(e.prevHash)}</div>
                    <div className="mono">hash {short(e.hash)}</div>
                    <div>Signed by {e.actorId}, {time(e.timestamp)}{e.receiverId ? (e.passed ? `, sent to ${name(e.receiverId)}` : `, not sent to ${name(e.receiverId)}`) : ""}</div>
                  </div>
                </article>
              </div>
            );
          })}
          {batch.status === "in_progress" && entries.length < STAGES.length && (
            <div className="ledger-step">
              <div className="ledger-link is-waiting" aria-hidden="true" />
              <article className="block block-waiting">
                <div className="block-seq">Next entry</div>
                <div className="block-stage">{STAGES[entries.length].label}</div>
                <p className="small muted">{entries.at(-1)?.receiverId ? `Sent to ${name(entries.at(-1).receiverId)}, waiting for its entry.` : "Waiting for this stage."}</p>
              </article>
            </div>
          )}
        </div>
      </section>

      <DisputesPanel batchId={batch.batchId} disputes={JSON.parse(JSON.stringify(disputes))} events={JSON.parse(JSON.stringify(events))}
        chainActors={chainActors} actors={actors} session={{ actorId: session.actorId, role: session.role }} />

      {/* keyed by the entry count, so the result is recalculated after a new entry, not kept from the first load */}
      <IntegrityCheck key={`${batch.batchId}-${all.length}`} batchId={batch.batchId}
        rows={all.map((e) => ({ seq: e.seq, title: e.event ? EVENT_TEXT[e.event.type] || "Event" : STAGES[e.stage].label, actorId: e.actorId, who: name(e.actorId), hash: e.hash }))}
        initial={{ valid: chain.valid, brokenAt: chain.brokenAt, results: chain.results, count: all.length }} />
    </div>
  );
}
