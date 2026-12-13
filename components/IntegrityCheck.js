"use client";
import { useState } from "react";

const short = (h) => `${h.slice(0, 12)}…`;

// M1 FE-5: recalculates every hash and checks every link and signature, entry by
// entry. The first result comes from the server when the page opens; the button
// asks the server to check again.
export default function IntegrityCheck({ batchId, rows, initial }) {
  const [res, setRes] = useState({ ...initial, at: null });
  const [busy, setBusy] = useState(false);

  async function verify() {
    setBusy(true);
    const r = await fetch(`/api/batches/${batchId}/verify`, { cache: "no-store" });
    const data = await r.json();
    setRes({ ...data, at: new Date() });
    setBusy(false);
  }

  const by = Object.fromEntries((res.results || []).map((r) => [r.seq, r]));
  return (
    <section className="card">
      <div className="card-head">
        <div><h2>Record integrity</h2><p className="muted small">Recalculates every hash and checks every link and signature, entry by entry.</p></div>
        <button className="btn-secondary" onClick={verify} disabled={busy}>{busy ? "Verifying" : "Verify chain"}</button>
      </div>
      <p className={`alert ${res.valid ? "alert-good" : "alert-bad"}`} role="status">
        {res.valid
          ? <><strong>Chain intact.</strong> {res.count === 1 ? "The entry matches its hash, link and signature." : `All ${res.count} entries match their hashes, links and signatures.`}</>
          : <><strong>Chain broken at entry {res.brokenAt}.</strong> {res.reason ? `The ${res.reason}.` : "An entry no longer matches what was signed."}</>}
        {" "}<span className="muted small">{res.at ? `Checked again at ${res.at.toLocaleTimeString("en-GB")}.` : "Checked when this page opened."}</span>
      </p>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Entry</th><th>Link to previous</th><th>Hash recalculated</th><th>Signature</th><th>Result</th></tr></thead>
          <tbody>
            {rows.map((row) => {
              const r = by[row.seq];
              if (!r) return null;
              return (
                <tr key={row.seq}>
                  <td><div>{row.seq}. {row.title}</div><div className="muted small">{row.who}</div></td>
                  <td className={r.linkOk ? "" : "bad-text"}>{r.linkOk ? (row.seq === 0 ? "First entry" : `Matches entry ${row.seq - 1}`) : "Does not match"}</td>
                  <td className={r.hashOk ? "" : "bad-text"}><div>{r.hashOk ? "Matches" : "Differs"}</div><div className="mono small muted">{short(row.hash)}</div></td>
                  <td className={r.sigOk ? "" : "bad-text"}>{r.sigOk ? `Valid, key of ${row.actorId}` : "Invalid"}</td>
                  <td><span className={`tag tag-${r.ok ? "good" : "bad"}`}>{r.ok ? "Verified" : "Failed"}</span></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
