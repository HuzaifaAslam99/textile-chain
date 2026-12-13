import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { certificateFor } from "@/lib/services";
import { getSettings } from "@/lib/platform";
import { canReadChain } from "@/lib/access";
import BatchView from "@/components/BatchView";

export const dynamic = "force-dynamic";

export default async function BatchPage({ params }) {
  const { batchId } = await params;
  const session = await getSession();
  if (!session) redirect("/login");
  const [data, rules] = await Promise.all([certificateFor(batchId), getSettings()]);
  if (!data) notFound();
  // SEC-3: only the accounts in this batch's chain (and administrators) read its full record.
  if (!canReadChain(session, data.batch, data.entries)) {
    return (
      <div className="page">
        <header className="page-head"><div><p className="kicker">Batch</p><h1 className="mono">{batchId}</h1></div></header>
        <section className="panel">
          <h2>This record is for the accounts in this batch</h2>
          <p className="muted">The full ledger chain, with every entry's checks, hashes, signatures, receipts and disputes, is visible only to the accounts that recorded or received this batch, and to administrators. Anyone can see its public certificate, which shows a summary of each stage, the businesses involved, the payment status and whether the record is intact.</p>
          <p><Link className="btn" href={`/certificate/${batchId}`}>Open the public certificate</Link></p>
        </section>
      </div>
    );
  }
  return <BatchView {...JSON.parse(JSON.stringify(data))} session={session} rules={rules} />;
}
