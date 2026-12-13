"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { tabHeaders } from "@/lib/tab";

const GROUPS = [
  { title: "Defect and trash limits", keys: (k) => k.startsWith("defectThreshold") },
  { title: "Yield ranges", keys: (k) => k.startsWith("yieldRange") },
  { title: "Tolerances", keys: (k) => k === "gsmTolerance" || k.startsWith("receiptTolerance") },
  { title: "Payment and Reliability Score", keys: (k) => k === "minScore" || k.startsWith("score.") },
];
const unitText = (u) => (u === "pct" || u === "%" ? "%" : u === "ratio" ? "ratio" : u === "score" ? "out of 100" : "");

// FR14.5: change thresholds with a reason; the server writes the change to the ledger.
export default function SettingsForm({ fields, values }) {
  const router = useRouter();
  const [v, setV] = useState(values);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const changed = fields.filter((f) => String(v[f.key]) !== String(values[f.key]));
  async function submit(e) {
    e.preventDefault();
    setBusy(true); setMsg(null);
    const res = await fetch("/api/admin/settings", { method: "POST", headers: { "Content-Type": "application/json", ...tabHeaders() }, body: JSON.stringify({ values: v, reason }) });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setMsg({ tone: "bad", text: data.error });
    setMsg({ tone: "good", text: `Saved ${data.changes.length} ${data.changes.length === 1 ? "change" : "changes"} as ledger entry ${data.seq}. New entries are checked against the new values.` });
    setReason("");
    router.refresh();
  }
  return (
    <form className="card settings" onSubmit={submit}>
      {GROUPS.map((g) => (
        <fieldset key={g.title}>
          <legend>{g.title}</legend>
          <div className="settings-grid">
            {fields.filter((f) => g.keys(f.key)).map((f) => (
              <label key={f.key} className={String(v[f.key]) !== String(values[f.key]) ? "is-changed" : ""}>{f.label}
                <span className="unit-input"><input type="number" step={f.step} min={f.min} max={f.max} required value={v[f.key]} onChange={(e) => setV({ ...v, [f.key]: e.target.value })} /><span className="muted small">{unitText(f.unit)}</span></span>
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      <label>Reason for the change, written to the ledger<textarea required rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="For example: Pakistan Cotton Standards Institute revised the trash limit for grade A lint" /></label>
      <div className="form-foot">
        <button disabled={busy || changed.length === 0 || !reason.trim()}>{busy ? "Saving" : changed.length ? `Save ${changed.length} ${changed.length === 1 ? "change" : "changes"}` : "No changes"}</button>
        {msg && <span className={`small ${msg.tone === "bad" ? "bad-text" : "tone-good"}`} role={msg.tone === "bad" ? "alert" : "status"}>{msg.text}</span>}
      </div>
    </form>
  );
}
