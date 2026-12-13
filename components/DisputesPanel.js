"use client";
import { tabHeaders } from "@/lib/tab";
import { useState } from "react";
import { useRouter } from "next/navigation";

// M9 FE-4/FE-5: file a dispute, respond, agree an outcome, submit a laboratory
// report, or (administrator) rule on an escalated dispute. Every step is a
// signed entry in the batch's ledger chain.
const date = (d) => new Date(d).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
const STATUS = { open: ["Open", "tag-warn"], responded: ["Response received", "tag-warn"], escalated: ["Escalated to administrator", "tag-bad"], resolved: ["Resolved", "tag-neutral"] };
const OUTCOME = { upheld: "Upheld: the complaint is correct", rejected: "Rejected: the complaint is not correct" };

function ActionForm({ url, action, label, children, secondary }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError(null);
    const form = new FormData(e.currentTarget);
    if (action) form.set("action", action);
    const res = await fetch(url, { method: "POST", body: form, headers: tabHeaders() });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(data.error || "Something went wrong");
    router.refresh();
  }
  return (
    <form onSubmit={submit} className="dispute-form">
      {children}
      <div className="form-foot">
        <button disabled={busy} className={secondary ? "btn-secondary" : ""}>{busy ? "Saving" : label}</button>
        {error && <span className="tone-bad" role="alert">{error}</span>}
      </div>
    </form>
  );
}

const Outcome = () => (
  <label>Outcome
    <select name="outcome" required defaultValue=""><option value="" disabled>Choose</option><option value="upheld">{OUTCOME.upheld}</option><option value="rejected">{OUTCOME.rejected}</option></select>
  </label>
);
const File = ({ label = "Evidence file" }) => <label>{label}<input type="file" name="evidence" required /></label>;
const Evidence = ({ hash, name, canOpen }) => hash
  ? <span className="evidence">{canOpen ? <a href={`/api/evidence/${hash}`}>{name || "evidence"}</a> : name || "evidence"} <span className="mono small muted">SHA-256 {hash.slice(0, 16)}</span></span>
  : null;

export default function DisputesPanel({ batchId, disputes, events, chainActors, actors, session }) {
  const me = session.actorId, isAdmin = session.role === "admin";
  const inChain = chainActors.includes(me);
  const active = disputes.some((d) => d.status !== "resolved");
  const name = (id) => actors[id]?.name || id;
  const seqOf = (disputeId, type) => events.find((e) => (e.event.disputeId === disputeId) && e.event.type === type)?.seq;

  return (
    <section className="panel disputes">
      <div className="panel-head">
        <div>
          <h2>Disputes</h2>
          <p className="muted small">Any actor in this chain can dispute another. Each step is signed into the ledger. Unresolved disputes go to an administrator after 14 days.</p>
        </div>
      </div>

      {disputes.length === 0 && <p className="muted">No disputes have been filed for this batch.</p>}

      {disputes.map((d) => {
        const party = [d.filedBy, d.against].includes(me);
        const canOpen = party || isAdmin;
        const [label, tone] = d.status !== "resolved" && d.status !== "escalated" && d.proposal ? [`Outcome proposed by ${name(d.proposal.by)}`, "tag-warn"] : STATUS[d.status];
        const url = `/api/disputes/${d.disputeId}`;
        const open = d.status === "open", responded = d.status === "responded", escalated = d.status === "escalated";
        return (
          <article key={d.disputeId} className="dispute">
            <header className="dispute-head">
              <div><span className="mono">{d.disputeId}</span> <span className="muted">filed by {name(d.filedBy)} against {name(d.against)}</span></div>
              <span className={`tag ${tone}`}>{d.status === "resolved" ? `${d.outcome === "upheld" ? "Upheld" : "Rejected"} by ${d.resolvedBy}` : label}</span>
            </header>
            <ol className="dispute-steps">
              <li><strong>Filed</strong> {date(d.filedAt)}, ledger entry {seqOf(d.disputeId, "dispute_filed") ?? ""}. {d.reason} <Evidence hash={d.evidence?.hash} name={d.evidence?.fileName} canOpen={canOpen} /></li>
              {d.response && <li><strong>Response</strong> {date(d.response.at)}. {d.response.statement} <Evidence hash={d.response.evidenceHash} name={d.response.fileName} canOpen={canOpen} /></li>}
              {d.proposal && d.status !== "resolved" && <li><strong>Proposed by {name(d.proposal.by)}</strong> {date(d.proposal.at)}: {OUTCOME[d.proposal.outcome]}. {d.proposal.reason}</li>}
              {d.status === "resolved" && (
                <li><strong>Resolved by {d.resolvedBy}</strong> {date(d.resolvedAt)}: {OUTCOME[d.outcome]}. {d.outcomeReason}
                  {d.lab && <> <Evidence hash={d.lab.evidenceHash} name={d.lab.fileName} canOpen={canOpen} /></>}
                  {d.outcome === "upheld" && <span className="tone-bad"> The batch's certificate was revoked.</span>}
                </li>
              )}
              {d.status !== "resolved" && !escalated && <li className="muted">Goes to an administrator on {date(d.escalatesOn)} if not resolved.</li>}
            </ol>

            {me === d.against && open && (
              <ActionForm url={url} action="respond" label="Send response">
                <label>Your response<textarea name="statement" rows={3} required maxLength={1000} /></label>
                <File />
              </ActionForm>
            )}
            {party && (open || responded) && d.proposal && d.proposal.by !== me && (
              <ActionForm url={url} action="accept" label={`Accept: ${d.proposal.outcome === "upheld" ? "upheld" : "rejected"}`}>
                <p className="small">{name(d.proposal.by)} proposes: {OUTCOME[d.proposal.outcome]}. Accepting resolves the dispute.</p>
              </ActionForm>
            )}
            {party && (open || responded) && (
              <details className="dispute-more"><summary>{d.proposal?.by === me ? "Change your proposed outcome" : "Propose an outcome"}</summary>
                <ActionForm url={url} action="propose" label="Propose" secondary>
                  <div className="fields"><Outcome /><label>Reason<input name="reason" required maxLength={1000} /></label></div>
                </ActionForm>
              </details>
            )}
            {party && d.status !== "resolved" && (
              <details className="dispute-more"><summary>Submit an independent laboratory report</summary>
                <ActionForm url={url} action="lab" label="Submit report and resolve" secondary>
                  <div className="fields"><label>Laboratory<input name="labName" required maxLength={120} /></label><label>Report number<input name="reportNo" required maxLength={60} /></label><Outcome /></div>
                  <File label="Laboratory report" />
                </ActionForm>
              </details>
            )}
            {isAdmin && escalated && (
              <ActionForm url={url} action="rule" label="Record ruling">
                <div className="fields"><Outcome /><label>Reason<input name="reason" required maxLength={1000} /></label></div>
              </ActionForm>
            )}
          </article>
        );
      })}

      {inChain && !active && (
        <details className="dispute-more dispute-new"><summary>File a dispute</summary>
          <ActionForm url={`/api/batches/${batchId}/disputes`} label="File dispute">
            <div className="fields">
              <label>Against
                <select name="against" required defaultValue=""><option value="" disabled>Choose an actor</option>
                  {chainActors.filter((id) => id !== me).map((id) => <option key={id} value={id}>{name(id)} ({id})</option>)}
                </select>
              </label>
              <File />
            </div>
            <label>Reason<textarea name="reason" rows={3} required maxLength={1000} placeholder="What is wrong, with the values you measured" /></label>
          </ActionForm>
        </details>
      )}
    </section>
  );
}
