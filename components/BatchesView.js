import Link from "next/link";
import { STAGES } from "@/lib/stages";
import { JourneyBar, CertChip, kg, day } from "./Viz";

const TONE = { high: "good", consistent: "warn", review: "bad", none: "neutral" };

// Every batch on record: who supplied each stage with their score, how far the
// batch got, whether its chain verifies and its payment status.
export default function BatchesView({ data, q, status }) {
  const { rows, actors, totals, shown } = data;
  const all = Object.values(totals).reduce((a, b) => a + b, 0);
  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="kicker">Every batch on record, with the actor at each stage and their reliability score</p>
          <h1>All batches</h1>
        </div>
      </header>

      <section className="tiles">
        <div className="tile"><div className="tile-label">Batches on record</div><div className="tile-num">{all}</div><div className="tile-sub">across every actor</div></div>
        <div className="tile tile-good"><div className="tile-label">Complete</div><div className="tile-num">{totals.complete || 0}</div><div className="tile-sub">reached the importer</div></div>
        <div className="tile tile-warn"><div className="tile-label">In progress</div><div className="tile-num">{totals.in_progress || 0}</div><div className="tile-sub">waiting for the next stage</div></div>
        <div className={`tile ${totals.blocked ? "tile-bad" : ""}`}><div className="tile-label">Blocked at dispatch</div><div className="tile-num">{totals.blocked || 0}</div><div className="tile-sub">stopped by a rule check</div></div>
        <div className={`tile ${shown.intact < rows.length ? "tile-bad" : "tile-good"}`}><div className="tile-label">Chains intact</div><div className="tile-num">{shown.intact} of {rows.length}</div><div className="tile-sub">verified on this visit</div></div>
      </section>

      <form className="filters" role="search">
        <label className="grow">Search<input name="q" defaultValue={q} placeholder="Batch ID or actor ID" /></label>
        <label>Status
          <select name="status" defaultValue={status}>
            <option value="">Any status</option>
            <option value="in_progress">In progress</option>
            <option value="blocked">Blocked</option>
            <option value="complete">Complete</option>
          </select>
        </label>
        <button className="btn-secondary">Apply</button>
      </form>

      <section className="card flush">
        {rows.length === 0 ? <p className="muted pad">No batches match. Try a different search or status.</p> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Batch</th>{STAGES.map((s) => <th key={s.key}>{s.label}</th>)}<th className="num">Now</th><th>Journey</th><th>Status</th></tr></thead>
              <tbody>
                {rows.map((b) => {
                  const last = b.stageEntries.at(-1);
                  return (
                    <tr key={b.batchId}>
                      <td><Link href={`/batches/${b.batchId}`} className="mono">{b.batchId}</Link><div className="muted small">{day(b.createdAt)}</div></td>
                      {STAGES.map((s, i) => {
                        const e = b.stageEntries.find((x) => x.stage === i);
                        const a = e && actors[e.actorId];
                        return (
                          <td key={s.key}>
                            {a ? <div className="actor-cell"><Link href={`/actors/${e.actorId}`}>{a.name}</Link><span className={`small tone-${TONE[a.band.key]}`} title={a.band.label}>{a.score ?? "-"}, {a.band.label}{e.passed ? "" : ", blocked here"}</span></div>
                              : <span className="muted small">{b.status === "blocked" ? "Not reached" : "Not yet"}</span>}
                          </td>
                        );
                      })}
                      <td className="num nowrap">{last ? kg(last.quantityKg) : "-"}</td>
                      <td><JourneyBar journey={b.journey} /></td>
                      <td><CertChip status={b.certStatus} batchStatus={b.status} passed={b.status === "blocked" ? false : undefined} />
                        <div className={`small ${b.intact ? "muted" : "bad-text"}`}>{b.intact ? `${b.entries} of ${b.entries} ${b.entries === 1 ? "entry" : "entries"} intact` : `Chain broken at entry ${b.brokenAt}`}</div>{b.openDisputes > 0 && <div className="small bad-text">{b.openDisputes} open {b.openDisputes === 1 ? "dispute" : "disputes"}</div>}{b.certStatus !== "not_issued" && <div className="small"><Link href={`/certificate/${b.batchId}`}>Certificate</Link></div>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
