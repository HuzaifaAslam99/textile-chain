import Link from "next/link";
import { STAGES } from "@/lib/stages";
import { failureReason } from "@/lib/ledger";
import { ResultTag } from "./Tags";

// Detailed record for every stage: values, rule checks and the hash link.
export default function BatchRecords({ batch, entries, chain }) {
  return (
    <div className="records">
      {STAGES.map((s, i) => {
        const e = entries.find((x) => x.stage === i);
        const r = e && chain.results.find((x) => x.seq === e.seq);
        if (!e) {
          const sentTo = entries.find((x) => x.stage === i - 1)?.receiverId;
          return (
            <section key={s.key} className="record is-waiting">
              <h3>{s.label}</h3>
              <p className="muted">{batch.status === "blocked" ? "Not reached. The batch was blocked at an earlier stage."
                : sentTo ? <>Sent to <Link href={`/actors/${sentTo}`}>{sentTo}</Link>, waiting for its entry.</>
                : "Waiting for this stage to record its entry."}</p>
            </section>
          );
        }
        const prev = entries.find((x) => x.stage === i - 1);
        return (
          <section key={s.key} className={`record ${r && !r.ok ? "is-broken" : e.passed ? "" : "is-failed"}`}>
            <header className="record-head">
              <h3>{s.label}</h3>
              <ResultTag passed={e.passed} />
            </header>
            <p className="record-by">Recorded by <Link href={`/actors/${e.actorId}`}>{e.actorId}</Link> on {new Date(e.timestamp).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}
              {e.receiverId && (e.passed ? <>, sent to <Link href={`/actors/${e.receiverId}`}>{e.receiverId}</Link></> : <>, addressed to {e.receiverId} but not sent</>)}</p>
            <dl className="figures">
              <div><dt>Grade</dt><dd>{e.grade}</dd></div>
              <div><dt>Quantity</dt><dd>{e.quantityKg} kg</dd></div>
              {e.gsm != null && <div><dt>GSM</dt><dd>{e.gsm}</dd></div>}
              <div><dt>{i === 0 ? "Trash content" : "Defect rate"}</dt><dd>{e.defectRate}%</dd></div>
              {prev && <div><dt>Yield</dt><dd>{(e.quantityKg / prev.quantityKg).toFixed(2)}</dd></div>}
            </dl>
            <ul className="checks">
              {e.checks.map((c) => <li key={c.rule} className={c.passed ? "check-ok" : "check-bad"}>{c.detail}</li>)}
            </ul>
            {r && !r.ok && <p className="alert alert-bad">Integrity failure: {failureReason(r)}.</p>}
            <p className="hashline">Hash {e.hash.slice(0, 24)}, linked to {e.prevHash.slice(0, 12)}, signed by {e.actorId}</p>
          </section>
        );
      })}
    </div>
  );
}
