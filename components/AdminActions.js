"use client";
import { tabHeaders } from "@/lib/tab";
import { useState } from "react";
import { useRouter } from "next/navigation";

async function post(url) {
  const res = await fetch(url, { method: "POST", headers: tabHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Something went wrong");
  return data;
}

// FR14.1: approve an account once every check is ticked, or reject it with a reason.
export function ReviewActions({ actorId, checklist = [], canApprove }) {
  const router = useRouter();
  const [checks, setChecks] = useState([]);
  const allTicked = checklist.every((c) => checks.includes(c.key));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  async function decide(decision) {
    setBusy(true); setError(null);
    try {
      const res = await fetch(`/api/admin/actors/${encodeURIComponent(actorId)}/verify`, { method: "POST", headers: { "Content-Type": "application/json", ...tabHeaders() }, body: JSON.stringify({ decision, reason, checks }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Something went wrong");
      router.refresh();
    } catch (e) { setError(e.message); }
    setBusy(false);
  }
  return (
    <div className="review">
      {!rejecting && checklist.length > 0 && (
        <fieldset className="checklist">
          <legend className="sr-only">Checks before approval</legend>
          {checklist.map((c) => (
            <label key={c.key} className="check">
              <input type="checkbox" checked={checks.includes(c.key)} onChange={(e) => setChecks(e.target.checked ? [...checks, c.key] : checks.filter((k) => k !== c.key))} />
              <span>{c.label}</span>
            </label>
          ))}
        </fieldset>
      )}
      {!rejecting ? (
        <div className="review-buttons">
          <button disabled={busy || !canApprove || !allTicked} title={allTicked ? undefined : "Tick every check first"} onClick={() => decide("approve")}>{busy ? "Saving" : "Approve"}</button>
          <button className="btn-secondary" disabled={busy} onClick={() => setRejecting(true)}>Reject</button>
        </div>
      ) : (
        <form className="review-reject" onSubmit={(e) => { e.preventDefault(); decide("reject"); }}>
          <label className="small">Reason, shown to the account holder<textarea required rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="For example: the CNIC photo is unreadable; upload a clearer scan" /></label>
          <div className="review-buttons"><button disabled={busy || !reason.trim()}>{busy ? "Saving" : "Reject with this reason"}</button><button type="button" className="btn-link" onClick={() => setRejecting(false)}>Cancel</button></div>
        </form>
      )}
      {error && <span className="tone-bad small" role="alert">{error}</span>}
    </div>
  );
}

// M1 FE-7: the same check that runs nightly, on demand.
export function IntegrityRun() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  return (
    <div className="verify">
      <div>
        <h2>Ledger integrity</h2>
        <p className="muted small">Recalculates every hash, link and signature in every batch, and in the platform ledger of score and settings changes, and revokes the certificate of any batch that fails.</p>
      </div>
      <button disabled={busy} onClick={async () => {
        setBusy(true); setError(null);
        try { setResult(await post("/api/admin/integrity")); router.refresh(); } catch (e) { setError(e.message); }
        setBusy(false);
      }}>{busy ? "Checking" : "Check every batch now"}</button>
      {error && <p className="alert alert-bad" role="alert">{error}</p>}
      {result && (() => {
        const n = (k, one, many) => `${k} ${k === 1 ? one : many}`;
        const platform = result.platformEntries ? `the platform ledger of score and settings changes (${n(result.platformEntries, "entry", "entries")})` : null;
        if (result.failed.length === 0) return (
          <p className="alert alert-good" role="status"><strong>All {n(result.checked, "batch", "batches")} intact{platform ? ", and the platform ledger" : ""}.</strong> Every entry matches its hash, link and signature{platform ? `, including ${platform}` : ""}.</p>
        );
        return (
          <div className="alert alert-bad" role="status">
            <strong>{result.batchFailures ? `${result.batchFailures} of ${n(result.checked, "batch", "batches")} failed` : `All ${n(result.checked, "batch", "batches")} intact`}{result.platformValid ? "." : result.batchFailures ? ", and the platform ledger failed." : ", but the platform ledger failed."}</strong>
            {result.failed.map((f) => f.batchId === "SYSTEM"
              ? <p key="SYSTEM">Platform ledger: entry {f.brokenAt}, {f.reason}.</p>
              : <p key={f.batchId}><a href={`/batches/${f.batchId}`}>{f.batchId}</a>: entry {f.brokenAt}, {f.reason}. Certificate revoked.</p>)}
          </div>
        );
      })()}
    </div>
  );
}
