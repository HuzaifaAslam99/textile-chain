import { redirect } from "next/navigation";
import Link from "next/link";
import { connectDB } from "@/lib/db";
import { Batch, Certificate } from "@/lib/models";
import { getSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

// Public: find a certificate by its number or the batch ID printed on the label
// (M9 FE-3), for a buyer whose QR code is damaged or missing.
export default async function Verify({ searchParams }) {
  const { q = "" } = await searchParams;
  const term = q.trim().toUpperCase();
  let notFound = false;
  if (term) {
    await connectDB();
    const byNo = await Certificate.findOne({ certificateNo: term.replace(/[^0-9A-F]/g, "").match(/.{1,4}/g)?.join("-") }, { batchId: 1 }).lean();
    const batch = byNo || await Batch.findOne({ batchId: term }, { batchId: 1 }).lean();
    if (batch) redirect(`/certificate/${batch.batchId}`);
    notFound = true;
  }
  const signedIn = Boolean(await getSession());
  return (
    <div className="page verify-page">
      {!signedIn && <div className="cert-top"><span className="brand">Textile Chain</span><span className="muted">Public verification. No account needed.</span></div>}
      <header className="page-head">
        <div>
          <p className="kicker">For buyers, customs officers and auditors</p>
          <h1>Verify a certificate</h1>
          <p className="muted">Enter the certificate number or the batch ID printed on the bale, roll or carton. The certificate is recalculated from the ledger when it opens.</p>
        </div>
      </header>
      <form className="card verify-form" role="search">
        <label>Certificate number or batch ID<input name="q" defaultValue={q} placeholder="5D71-6E57-03B1-2105 or TC-20261203-K4M2Q" autoComplete="off" required /></label>
        <button>Open certificate</button>
        {notFound && <p className="alert alert-bad" role="alert"><strong>No certificate or batch matches {q}.</strong> Check the number on the label. A number that matches nothing may be forged.</p>}
      </form>
      {!signedIn && <p className="muted small">Part of the chain? <Link href="/login">Sign in</Link></p>}
    </div>
  );
}
