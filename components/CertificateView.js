import Link from "next/link";
import { STAGES } from "@/lib/stages";
import { STATUS_TEXT } from "@/lib/certificate";

const EXPLAIN = {
  cleared: "Every condition below is met. The buyer can release payment through their own bank.",
  not_recommended: "One or more conditions below are not met yet, so the buyer should not release payment.",
  disputed: "A dispute about this batch is in progress. Payment should wait until it is resolved.",
  revoked: "This certificate has been revoked and must not be relied on.",
  not_issued: "A certificate is issued when the batch's first dispatch passes its checks. This batch's first entry failed.",
};
const date = (d) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

// M9: the public certificate. Everything on it is recalculated from the ledger when the page opens.
export default function CertificateView({ batch, entries, chain, actors, disputes, certificate, status, conditions, qrSvg, signedIn }) {
  const first = entries[0], last = entries.at(-1);
  const name = (id) => actors[id]?.name || id;
  return (
    <div className="cert-page">
      <div className="cert-top"><span className="brand">Textile Chain</span><span className="muted">Public verification. No account needed.</span></div>
      <article className={`cert cert-${status}`}>
        <div className="cert-head">
          <div className="cert-title">
            <p className="kicker">Certificate of supply chain record</p>
            <h1>Batch {batch.batchId}</h1>
            {first && <p className="muted">Registered by {name(first.actorId)}, {first.quantityKg} kg of grade {first.grade} cotton{last && last.stage > 0 ? `, now ${last.quantityKg} kg at the ${STAGES[last.stage].label.toLowerCase()} stage` : ""}.</p>}
            <dl className="cert-meta">
              <div><dt>Certificate number</dt><dd className="mono">{certificate?.certificateNo || "Not issued"}</dd></div>
              <div><dt>Issued</dt><dd>{certificate ? date(certificate.issuedAt) : "Not issued"}</dd></div>
            </dl>
          </div>
          {qrSvg && (
            <figure className="cert-qr">
              <div role="img" aria-label="QR code that opens this certificate" dangerouslySetInnerHTML={{ __html: qrSvg }} />
              <figcaption>Scan to open this page and check it again</figcaption>
            </figure>
          )}
        </div>

        <section className="cert-status" aria-live="polite">
          <div>
            <p className="small muted">Payment status</p>
            <p className="cert-status-title">{STATUS_TEXT[status]}</p>
            <p>{EXPLAIN[status]}</p>
            {certificate?.revokedAt && <p className="cert-revoke-note"><strong>Revoked on {date(certificate.revokedAt)}.</strong> {certificate.revokeReason}</p>}
          </div>
          <div className="cert-integrity">
            <p className={chain.valid ? "tone-good" : "tone-bad"}><strong>{chain.valid ? "Record intact" : "Integrity check failed"}</strong></p>
            <p className="small muted">{chain.valid ? `${chain.results.length} signed entries verified just now` : `Entry ${chain.brokenAt} was changed after it was signed`}</p>
          </div>
        </section>

        <section>
          <h2>Conditions for payment</h2>
          <ul className="cert-conditions">
            {conditions.map((c) => (
              <li key={c.key} className={c.ok ? "is-met" : "is-unmet"}>
                <span className="cond-mark">{c.ok ? "Met" : "Not met"}</span>
                <span>{c.label}{c.detail && <span className="cond-detail">{c.detail}</span>}</span>
              </li>
            ))}
          </ul>
        </section>

        <section>
          <h2>Record of each stage</h2>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Stage</th><th>Recorded by</th><th>Date</th><th>Grade</th><th className="num">Quantity</th><th className="num">GSM</th><th className="num">Defects</th><th>Checks</th></tr></thead>
              <tbody>
                {entries.map((e) => (
                  <tr key={e.hash}>
                    <td><strong>{STAGES[e.stage].label}</strong></td>
                    <td><span className="actor-cell">{name(e.actorId)}<span className="score-mini muted">Score {actors[e.actorId]?.score ?? "none"}, {actors[e.actorId]?.verified ? "verified" : "not verified"}</span></span></td>
                    <td>{date(e.timestamp)}</td><td>{e.grade}</td><td className="num">{e.quantityKg} kg</td><td className="num">{e.gsm ?? ""}</td><td className="num">{e.defectRate}%</td>
                    <td className={e.passed ? "tone-good" : "tone-bad"}>{e.checks.filter((c) => c.passed).length} of {e.checks.length} passed</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {disputes.length > 0 && (
          <section>
            <h2>Disputes</h2>
            <ul className="cert-disputes">
              {disputes.map((d) => (
                <li key={d.disputeId}>
                  <span className="mono">{d.disputeId}</span> filed by {name(d.filedBy)} against {name(d.against)} on {date(d.filedAt)}:{" "}
                  {d.status === "resolved" ? <strong>{d.outcome === "upheld" ? "upheld" : "rejected"} by {d.resolvedBy}</strong> : <strong>{d.status}</strong>}
                </li>
              ))}
            </ul>
          </section>
        )}

        <footer className="cert-foot">
          <p>Each entry is linked to the one before it by its SHA-256 hash and signed with the Ed25519 key of the actor who recorded it. This page recalculates the whole chain every time it opens. Textile Chain does not hold or move money: the status tells the buyer whether to release payment through their own bank.</p>
        </footer>
      </article>
      <div className="cert-actions print-hide">
        {certificate && <a className="btn" href={`/api/certificates/${batch.batchId}/pdf`}>Download PDF</a>}
        {signedIn && <Link className="btn btn-secondary" href={`/batches/${batch.batchId}`}>See the full batch record</Link>}
      </div>
    </div>
  );
}
