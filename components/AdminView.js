import Link from "next/link";
import { ROLE_NAMES } from "@/lib/stages";
import { ReviewActions, IntegrityRun } from "./AdminActions";
import { DOC_KINDS, FBR_VERIFY_URL, fbrSearchNumber, ntnOwnerNote } from "@/lib/documents";

const NOW_TEXT = { rejected: "Waiting for corrections", pending: "Sent again for review", verified: "Verified since", unverified: "Not sent again" };
const date = (d) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

// Administrator dashboard: escalated disputes (M9 FE-5), account verification
// (needed for a cleared certificate, M9 FE-2) and the integrity run (M1 FE-7).
export default function AdminView({ session, open, resolved, pending, notReady = { rejected: 0, incomplete: 0 }, verified = { total: 0, byRole: {}, recent: [] }, rejected = { total: 0, accounts: 0, waiting: 0, recent: [] }, revoked }) {
  const escalated = open.filter((d) => d.status === "escalated");
  return (
    <div className="page">
      <header className="page-head">
        <div><p className="kicker">Administrator</p><h1>{session.name}</h1></div>
        <div className="head-actions"><span className="tag tag-bad">{escalated.length} escalated</span><span className="tag tag-warn">{pending.length} to review</span><Link className="btn-secondary" href="/admin/settings">Rules and thresholds</Link></div>
      </header>

      <section className="panel"><IntegrityRun /></section>

      <section className="panel">
        <h2>Disputes in progress <span className="count">{open.length}</span></h2>
        <p className="muted small">You rule on a dispute once it has been unresolved for 14 days. Open the batch to read both sides' evidence and record a ruling.</p>
        {open.length === 0 ? <p className="muted">No disputes are in progress.</p> : (
          <div className="table-wrap"><table>
            <thead><tr><th>Dispute</th><th>Batch</th><th>Filed by</th><th>Against</th><th>Filed</th><th>Status</th><th></th></tr></thead>
            <tbody>{open.map((d) => (
              <tr key={d.disputeId}>
                <td className="mono">{d.disputeId}</td><td><Link href={`/batches/${d.batchId}`}>{d.batchId}</Link></td>
                <td>{d.filedBy}</td><td>{d.against}</td><td>{date(d.filedAt)}</td>
                <td>{d.status === "escalated" ? <span className="tag tag-bad">Escalated</span> : <span className="tag tag-warn">Escalates {date(d.escalatesOn)}</span>}</td>
                <td>{d.status === "escalated" && <Link className="btn" href={`/batches/${d.batchId}`}>Rule</Link>}</td>
              </tr>))}</tbody>
          </table></div>
        )}
      </section>

      <section className="panel">
        <h2>Verification requests <span className="count">{pending.length}</span></h2>
        <p className="muted small">Compare the typed details with each document, and look up each NTN on FBR, or each foreign company in its country's business register. Tick every check to approve; the ticked checks are saved with the approval (FR14.1). An account can register, record, send and receive batches only once you have verified it.</p>
        {pending.length === 0 ? <p className="muted">No account is waiting for review.</p> : (
          <div className="review-list">{pending.map((a) => (
            <article key={a.actorId} className="review-card">
              <header className="review-card-head">
                <div><strong>{a.name}</strong> <span className="mono small muted">{a.actorId}</span></div>
                <span className="muted small">{ROLE_NAMES[a.role]}{a.based === "abroad" ? `, registered in ${a.details.country}` : ""}, joined {a.createdAt ? date(a.createdAt) : ""}</span>
              </header>
              <div className="review-card-body">
                {a.earlierRejections?.length > 0 && (
                  <p className="ntn-note ntn-note-warn earlier-rejection">
                    Rejected {a.earlierRejections.length === 1 ? "once" : `${a.earlierRejections.length} times`} before. Last reason, on {date(a.earlierRejections[0].at)}: "{a.earlierRejections[0].reason}". Check that it has been corrected.
                  </p>
                )}
                <div>
                  <h3 className="review-sub">Details given</h3>
                  <dl className="detail-list">{a.fields.map((f) => (
                    <div key={f.key}><dt>{f.label}</dt><dd className={["cnic", "ntn", "mobile"].includes(f.key) ? "mono" : undefined}>{a.details[f.key] ?? <span className="muted">Not given</span>}{f.key === "landAcres" && a.details[f.key] != null ? " acres" : ""}</dd></div>
                  ))}</dl>
                  {a.based === "abroad" && (
                    <p className="ntn-note">Foreign company. Look up {a.details.businessName} in the official business register of {a.details.country}, and check that the registration number {a.details.registrationNumber} matches.</p>
                  )}
                  {a.role !== "farmer" && a.details.ntn && (<>
                    {ntnOwnerNote(a.details) && <p className={`ntn-note ntn-note-${ntnOwnerNote(a.details).tone}`}>{ntnOwnerNote(a.details).text}</p>}
                    <div className="fbr-check">
                      <span className="muted small">Search FBR for</span>
                      <span className="mono copy-number" title="Click to select, then copy">{fbrSearchNumber(a.details.ntn)}</span>
                      <a className="small" href={FBR_VERIFY_URL} target="_blank" rel="noreferrer">Open FBR</a>
                      <p className="muted small">On FBR, open Search Taxpayers, then NTN Inquiry and Active Taxpayers (IT). Choose {fbrSearchNumber(a.details.ntn).length === 13 ? "CNIC" : "NTN"} as the key.</p>
                    </div>
                  </>)}
                </div>
                <div>
                  <h3 className="review-sub">Documents</h3>
                  <ul className="doc-links">{a.required.map((k) => {
                    const d = a.documents.find((x) => x.kind === k);
                    return <li key={k}>{d ? <a href={`/api/documents/${d.hash}`} target="_blank" rel="noreferrer">{DOC_KINDS[k].label}</a> : <span className="muted">{DOC_KINDS[k].label}: missing</span>}{d && <span className="muted small"> {d.fileName}</span>}</li>;
                  })}</ul>
                </div>
                <div>
                  <h3 className="review-sub">Checks</h3>
                  <ReviewActions actorId={a.actorId} checklist={a.checklist} canApprove />
                </div>
              </div>
            </article>))}
          </div>
        )}
        {notReady.incomplete > 0 && (
          <p className="muted small not-ready">
            Not listed: {notReady.incomplete} {notReady.incomplete > 1 ? "accounts have" : "account has"} not sent every detail and document yet. They appear here once everything is in.
          </p>
        )}
      </section>

      <section className="panel">
        <h2>Verified accounts <span className="count">{verified.total}</span></h2>
        {verified.total === 0 ? <p className="muted">No account has been verified yet.</p> : (
          <>
            <p className="muted small">{["farmer", "mill", "manufacturer", "importer"].filter((r) => verified.byRole[r]).map((r) => `${verified.byRole[r]} ${ROLE_NAMES[r].toLowerCase()}${verified.byRole[r] > 1 ? "s" : ""}`).join(", ")}.{verified.total > verified.recent.length ? ` The ${verified.recent.length} most recent are listed.` : ""}</p>
            <div className="table-wrap"><table>
              <thead><tr><th>Account</th><th>Role</th><th>Verified on</th><th>Approved by</th></tr></thead>
              <tbody>{verified.recent.map((a) => (
                <tr key={a.actorId}>
                  <td><span className="actor-cell"><Link href={`/actors/${a.actorId}`}>{a.name}</Link><span className="mono small muted">{a.actorId}</span></span></td>
                  <td>{ROLE_NAMES[a.role]}{a.registeredIn && <div className="muted small">Registered in {a.registeredIn}</div>}</td>
                  <td>{a.verifiedAt ? date(a.verifiedAt) : <span className="muted">Not recorded</span>}</td>
                  <td>{a.reviewedBy ? <span className="mono small">{a.reviewedBy}</span> : <span className="muted small">Verified before document checks</span>}</td>
                </tr>))}</tbody>
            </table></div>
          </>
        )}
      </section>

      <section className="panel">
        <h2>Rejections <span className="count">{rejected.total}</span></h2>
        <p className="muted small">Every rejection you have made, newest first. A rejection stays on record after the account corrects and sends again; the last column shows where the account stands now.</p>
        {rejected.total === 0 ? <p className="muted">No account has been rejected.</p> : (
          <>
            <p className="muted small">{rejected.total} {rejected.total > 1 ? "rejections" : "rejection"} across {rejected.accounts} {rejected.accounts > 1 ? "accounts" : "account"}; {rejected.waiting} still waiting for corrections.{rejected.total > rejected.recent.length ? ` The ${rejected.recent.length} most recent are listed.` : ""}</p>
            <div className="table-wrap"><table>
              <thead><tr><th>Account</th><th>Role</th><th>Reason</th><th>Rejected on</th><th>Rejected by</th><th>Now</th></tr></thead>
              <tbody>{rejected.recent.map((a, k) => (
                <tr key={`${a.actorId}-${k}`}>
                  <td><span className="actor-cell"><Link href={`/actors/${a.actorId}`}>{a.name}</Link><span className="mono small muted">{a.actorId}</span></span></td>
                  <td>{ROLE_NAMES[a.role]}</td>
                  <td className="reason-cell">{a.reason}</td>
                  <td>{a.reviewedAt ? date(a.reviewedAt) : <span className="muted">Not recorded</span>}</td>
                  <td><span className="mono small">{a.reviewedBy}</span></td>
                  <td><span className={`tag tag-${{ rejected: "bad", pending: "warn", verified: "good" }[a.now] || "neutral"}`}>{NOW_TEXT[a.now] || a.now}</span></td>
                </tr>))}</tbody>
            </table></div>
          </>
        )}
      </section>

      <section className="panel">
        <h2>Recently revoked certificates</h2>
        {revoked.length === 0 ? <p className="muted">No certificate has been revoked.</p> : (
          <ul className="failed-list">{revoked.map((c) => <li key={c.batchId}><Link href={`/certificate/${c.batchId}`}>{c.batchId}</Link><span>{date(c.revokedAt)}: {c.revokeReason}</span></li>)}</ul>
        )}
      </section>

      {resolved.length > 0 && (
        <section className="panel">
          <h2>Recently resolved disputes</h2>
          <div className="table-wrap"><table>
            <thead><tr><th>Dispute</th><th>Batch</th><th>Outcome</th><th>Decided by</th><th>Resolved</th></tr></thead>
            <tbody>{resolved.map((d) => (
              <tr key={d.disputeId}><td className="mono">{d.disputeId}</td><td><Link href={`/batches/${d.batchId}`}>{d.batchId}</Link></td>
                <td className={d.outcome === "upheld" ? "tone-bad" : ""}>{d.outcome === "upheld" ? "Upheld" : "Rejected"}</td><td>{d.resolvedBy}</td><td>{date(d.resolvedAt)}</td></tr>))}</tbody>
          </table></div>
        </section>
      )}
    </div>
  );
}
