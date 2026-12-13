"use client";
import { useState } from "react";

export default function VerifyButton({ batchId }) {
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);

  async function verify() {
    setBusy(true);
    const r = await fetch(`/api/batches/${batchId}/verify`, { cache: "no-store" });
    setRes(await r.json());
    setBusy(false);
  }

  return (
    <div className="verify">
      <div>
        <h2>Record integrity</h2>
        <p className="muted small">Recalculates every hash and checks every link and signature in this batch.</p>
      </div>
      <button className="btn-secondary" onClick={verify} disabled={busy}>{busy ? "Verifying" : "Verify chain"}</button>
      {res && (res.valid
        ? <p className="alert alert-good" role="status"><strong>Chain intact.</strong> {res.count === 1 ? "The entry matches its hash, link and signature." : `All ${res.count} entries match their hashes, links and signatures.`}</p>
        : <p className="alert alert-bad" role="status"><strong>Chain broken at entry {res.brokenAt + 1}.</strong> The {res.reason}.</p>)}
    </div>
  );
}