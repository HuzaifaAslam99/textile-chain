import Link from "next/link";
import { ROLE_LABELS, STAGES } from "@/lib/stages";
import { BANDS } from "@/lib/insights";
import { ScoreScale, BandChip, HistoryChart, JourneyBar, CertChip, Chip, kg, day } from "./Viz";

const RULE_TEXT = { defect_rate: "Defect or trash limit", grade_consistency: "Grade cannot improve", yield_ratio: "Yield within range", gsm_match: "GSM matches",
  receipt_weight: "Weight received matches weight sent", receipt_grade: "Grade received matches grade declared" };
const DISPUTE_TEXT = { open: "Open", responded: "Responded", escalated: "With the administrator", resolved: "Resolved" };

// M4: an actor's reliability score, how it got there and what counts against it.
export default function ActorView({ data, isMe }) {
  const { actor, score, band, change, history, rules, entries, disputes, receiptMismatches = 0, recorded, params } = data;
  const passedRate = score ? Math.round((score.passed / score.total) * 100) : null;
  const blocked = (score?.failed || 0) - (score?.upheldDisputes || 0) - (score?.receiptMismatches || 0);
  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="kicker">{ROLE_LABELS[actor.role] || actor.role}, actor ID <span className="mono">{actor.actorId}</span>{actor.createdAt ? `, member since ${day(actor.createdAt)}` : ""}</p>
          <h1>{isMe ? "Your reliability score" : actor.name}</h1>
          {isMe && <p className="muted">{actor.name}</p>}
        </div>
        <Chip tone={actor.status === "verified" ? "good" : actor.status === "rejected" ? "bad" : actor.status === "pending" ? "warn" : "neutral"}>
          {actor.status === "verified" ? `Verified account${actor.verifiedAt ? `, ${day(actor.verifiedAt)}` : ""}` : actor.status === "pending" ? "Verification pending" : actor.status === "rejected" ? "Verification rejected" : "Not verified yet"}</Chip>
      </header>

      <section className="grid-score">
        <div className="card">
          <div className="card-head"><h2>Reliability score</h2><span className="muted small">Module 4</span></div>
          <div className="score-row">
            <span className="score-hero-num">{score?.score ?? "-"}<span className="score-hero-sub">out of 100</span></span>
            <div className="score-facts">
              <BandChip band={band} />
              {score?.total ? <div><strong>{score.passed} of {score.total}</strong> counted {score.total === 1 ? "record" : "records"} in this account's favour</div> : <div>Starting score: the average across all accounts</div>}
              {change != null && <div className="muted">{change === 0 ? "Unchanged by the latest entry" : `${change > 0 ? "Up" : "Down"} ${Math.abs(change)} after the latest entry`}</div>}
            </div>
          </div>
          <ScoreScale score={score?.score ?? null} />
          <dl className="facts">
            <div><dt>Entries recorded</dt><dd>{entries.length}</dd></div>
            <div><dt>Blocked entries</dt><dd className={blocked ? "bad-text" : ""}>{blocked}</dd></div>
            <div><dt>Upheld disputes against</dt><dd className={score?.upheldDisputes ? "bad-text" : ""}>{score?.upheldDisputes || 0}</dd></div>
            <div><dt>Receipt mismatches against</dt><dd className={receiptMismatches ? "bad-text" : ""}>{receiptMismatches}</dd></div>
            <div><dt>Passed first time</dt><dd>{passedRate == null ? "-" : `${passedRate}%`}</dd></div>
          </dl>
          <div className="card-foot">
            Every entry that passed its checks counts for the account; every blocked entry, every receipt that did not match what it sent, and every dispute upheld against it counts against it.
            Recent records weigh more: each older one counts {params ? `${params.decay}` : "0.9"} times the next. A new account starts at the average across all accounts, as if it had {params ? params.priorWeight : 2} average records, and the score never falls below {params ? params.floor : 20}.
          </div>
        </div>
        <div className="card">
          <div className="card-head"><h2>Score over time</h2><span className="muted small">{recorded ? "Each change as recorded in the ledger; red points are drops" : "After each record; red points are failures"}</span></div>
          <HistoryChart history={history} />
          <ul className="band-key">
            {BANDS.map((b, i) => <li key={b.key}><BandChip band={b} /> <span className="muted small">{i === 0 ? `${b.min} and above` : i === BANDS.length - 1 ? `below ${BANDS[i - 1].min}` : `${b.min} to ${BANDS[i - 1].min - 1}`}</span></li>)}
          </ul>
        </div>
      </section>

      {recorded && (
        <section className="card">
          <div className="card-head"><h2>Why the score moved</h2><span className="muted small">Each change is a signed entry in the platform ledger (Module 4 FE-6)</span></div>
          <ul className="feed">
            {[...history].reverse().slice(0, 12).map((h) => (
              <li key={h.seq} className={`feed-${h.from == null ? "info" : h.score >= h.from ? "good" : "bad"}`}>
                <div className="feed-body">
                  <div className="feed-title">{h.from == null ? `Score recorded at ${h.score}` : `${h.from} to ${h.score}`}</div>
                  <div className="muted small">{h.reason}{h.batchId && <>, <Link href={`/batches/${h.batchId}`} className="mono">{h.batchId}</Link></>}. Ledger entry {h.seq}, <span className="mono">{h.hash.slice(0, 12)}…</span></div>
                </div>
                <div className="feed-when">{day(h.at)}</div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="grid-split">
        <div className="card">
          <div className="card-head"><h2>Checks at dispatch</h2><span className="muted small">Every rule run on this actor's entries</span></div>
          {rules.length === 0 ? <p className="muted small">No checks run yet.</p> : (
            <ul className="rule-list">
              {rules.map((r) => (
                <li key={r.rule}>
                  <div className="dest-row"><span>{RULE_TEXT[r.rule] || r.rule}</span><span className={r.failed ? "bad-text" : ""}>{r.run - r.failed} of {r.run} passed</span></div>
                  <div className="bar"><span style={{ width: `${Math.round(((r.run - r.failed) / r.run) * 100)}%` }} />{r.failed > 0 && <i style={{ width: `${Math.round((r.failed / r.run) * 100)}%` }} />}</div>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="card">
          <div className="card-head"><h2>Disputes</h2><span className="muted small">Filed by or against this actor</span></div>
          {disputes.length === 0 ? <p className="muted small">No disputes.</p> : (
            <ul className="feed">
              {disputes.map((d) => (
                <li key={d.disputeId} className={`feed-${d.outcome === "upheld" ? "bad" : d.status === "resolved" ? "good" : "info"}`}>
                  <div className="feed-body">
                    <div className="feed-title">{d.disputeId}: {d.filedByName} against {d.againstName}</div>
                    <div className="muted small"><Link href={`/batches/${d.batchId}`} className="mono">{d.batchId}</Link>, {d.status === "resolved" ? `resolved, ${d.outcome}` : DISPUTE_TEXT[d.status]}</div>
                  </div>
                  <div className="feed-when">{day(d.filedAt)}</div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section className="card">
        <div className="card-head"><h2>Entries</h2><span className="muted small">Every stage this actor recorded, newest first</span></div>
        {entries.length === 0 ? <p className="muted small">No entries yet.</p> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Batch</th><th>Stage</th><th>Grade</th><th className="num">Quantity</th><th className="num">Defects</th><th>Checks</th><th>Journey</th><th>Status</th></tr></thead>
              <tbody>
                {entries.map((e) => (
                  <tr key={`${e.batchId}-${e.seq}`}>
                    <td><Link href={`/batches/${e.batchId}`} className="mono">{e.batchId}</Link><div className="muted small">{day(e.timestamp)}{e.correctionOf != null ? `, correction of entry ${e.correctionOf}` : ""}</div></td>
                    <td>{STAGES[e.stage].label}</td><td>{e.grade}</td><td className="num">{kg(e.quantityKg)}</td><td className="num">{e.defectRate}%</td>
                    <td>{e.passed ? <Chip tone="good">Passed</Chip> : <><Chip tone="bad">Failed</Chip><div className="small bad-text">{e.failed.join("; ")}</div></>}
                      {e.mismatchAgainst && <div className="small muted">Receipt Mismatch raised against {e.mismatchAgainst}: {e.mismatchDetail.join("; ")}</div>}</td>
                    <td><JourneyBar journey={e.journey} /></td>
                    <td><CertChip status={e.certStatus} batchStatus={e.batchStatus} passed={e.passed} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
