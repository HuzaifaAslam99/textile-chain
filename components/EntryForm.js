"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { STAGES, ROLE_LABELS, GRADES } from "@/lib/stages";
import { RULES, runChecks, isReceiptCheck, recordsReceivedWeight } from "@/lib/rules";
import ReceiverPicker from "./ReceiverPicker";
import { tabHeaders } from "@/lib/tab";

const num = (v) => (v === "" || v == null || Number.isNaN(Number(v)) ? null : Number(v));
const pctOf = (x) => Math.round(x * 1000) / 10;

// One gauge: a track with an allowed zone, a limit mark and the current value.
function Gauge({ title, verdict, ok, value, min = 0, max, zone, marks, scale }) {
  const tone = value == null ? "idle" : ok ? "ok" : "bad";
  const pos = (x) => `${Math.max(0, Math.min(100, ((x - min) / (max - min)) * 100))}%`;
  return (
    <div className={`gauge gauge-${tone}`}>
      <div className="gauge-head"><span className="gauge-title">{title}</span><span className="gauge-verdict">{verdict}</span></div>
      <div className="gauge-track">
        <span className="gauge-zone" style={{ left: pos(zone[0]), width: `calc(${pos(zone[1])} - ${pos(zone[0])})` }} />
        {marks.map((m) => <span key={m} className="gauge-mark" style={{ left: pos(m) }} />)}
        {value != null && <span className="gauge-needle" style={{ left: pos(value) }} />}
      </div>
      <div className="gauge-scale">{scale.map((s, i) => <span key={i}>{s}</span>)}</div>
    </div>
  );
}

function Ladder({ title, verdict, ok, picked, allowed, note }) {
  return (
    <div className={`gauge gauge-${!picked ? "idle" : ok ? "ok" : "bad"}`}>
      <div className="gauge-head"><span className="gauge-title">{title}</span><span className="gauge-verdict">{verdict}</span></div>
      <div className="ladder">
        {GRADES.map((x) => <span key={x} className={`rung ${allowed(x) ? "rung-ok" : "rung-bad"} ${x === picked ? "is-picked" : ""}`}>{x}</span>)}
      </div>
      <div className="gauge-scale"><span>{note}</span></div>
    </div>
  );
}

const EMPTY = { grade: "", quantityKg: "", receivedKg: "", defectRate: "", gsm: "", receiverId: "" };

/**
 * Farmer registration (no batchId), every later stage's entry, and corrections of a
 * blocked entry (FR10.3). The same checks the server runs (lib/rules.js) run here
 * as the actor types, with the thresholds in force (FR14.5), so a failure is
 * visible before the entry is signed.
 * correction: { seq, values, failed } of the blocked entry being corrected
 */
export default function EntryForm({ batchId, stage, prev, receivers = [], rules = RULES, correction = null }) {
  const router = useRouter();
  const [v, setV] = useState({ ...EMPTY, receivedKg: prev && recordsReceivedWeight(stage) ? String(prev.quantityKg) : "" });
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const isFarm = stage === 0;
  const next = STAGES[stage + 1];
  const nextLabel = next ? ROLE_LABELS[next.role].toLowerCase() : "";
  const set = (k) => (e) => setV({ ...v, [k]: e.target.value });
  const withReceived = Boolean(prev) && recordsReceivedWeight(stage);
  const receipt = !next && Boolean(prev); // the importer's entry is a receipt

  const q = num(v.quantityKg), d = num(v.defectRate), g = num(v.gsm), r = withReceived ? num(v.receivedKg) : null;
  const limit = rules.defectThreshold[stage];
  const checks = runChecks(stage, prev, { grade: v.grade || "A", quantityKg: q ?? 0, defectRate: d ?? 0, gsm: g ?? 0, ...(withReceived ? { receivedKg: r ?? prev.quantityKg } : {}) }, rules);
  const ok = Object.fromEntries(checks.map((c) => [c.rule, c.passed]));
  const filled = {
    defect_rate: d != null, receipt_defect: d != null, yield_ratio: Boolean(prev) && q != null, grade_consistency: Boolean(v.grade), receipt_grade: Boolean(v.grade),
    gsm_match: g != null, receipt_gsm: g != null, receipt_weight: receipt ? q != null : r != null,
  };
  const own = checks.filter((c) => !isReceiptCheck(c.rule));
  const recv = checks.filter((c) => isReceiptCheck(c.rule));
  const ownFails = own.filter((c) => filled[c.rule] && !c.passed);
  const recvFails = recv.filter((c) => filled[c.rule] && !c.passed);
  const allIn = checks.every((c) => filled[c.rule]);
  const base = withReceived ? (r ?? prev.quantityKg) : prev?.quantityKg;
  const ratio = prev && q != null && base > 0 ? q / base : null;
  const [lo, hi] = prev && rules.yieldRange[stage] ? rules.yieldRange[stage] : [0, 1];
  const wTol = pctOf(rules.receiptTolerance.weight), gTol = pctOf(rules.receiptTolerance.gsm), drTol = pctOf(rules.gsmTolerance);
  const sender = prev?.name || "the sender";
  const drift = prev?.gsm != null && g != null ? Math.abs(g - prev.gsm) / prev.gsm : null;
  const sentRatio = receipt ? (q != null ? q / prev.quantityKg : null) : r != null ? r / prev?.quantityKg : null;
  const word = isFarm ? "Trash content" : "Defect rate";
  const names = { defect_rate: word.toLowerCase(), yield_ratio: "yield", grade_consistency: "grade", gsm_match: "GSM" };

  async function submit(e) {
    e.preventDefault();
    if (next && !v.receiverId) return setMsg({ tone: "bad", title: "Choose who receives this batch", lines: [`Search for ${/^[aeiou]/.test(nextLabel) ? "an" : "a"} ${nextLabel} in Send to. Only the account you choose can record the next stage.`] });
    setBusy(true); setMsg(null);
    const body = { grade: v.grade, quantityKg: v.quantityKg, defectRate: v.defectRate, ...(isFarm ? {} : { gsm: v.gsm }),
      ...(withReceived ? { receivedKg: v.receivedKg } : {}), ...(next ? { receiverId: v.receiverId } : {}), ...(correction ? { correctionOf: correction.seq } : {}) };
    const url = batchId ? `/api/batches/${batchId}/entries` : "/api/batches";
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...tabHeaders() }, body: JSON.stringify(body) });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) return setMsg({ tone: "bad", title: "Not recorded", lines: [data.error] });
    const failedOwn = data.entry.checks.filter((c) => !c.passed && !isReceiptCheck(c.rule));
    const failedRecv = data.entry.checks.filter((c) => !c.passed && isReceiptCheck(c.rule));
    const to = data.entry.receiverId;
    const id = data.batch.batchId;
    const mismatchLine = data.entry.mismatchAgainst ? [`Receipt Mismatch raised against ${data.entry.mismatchAgainst}: ${failedRecv.map((c) => c.detail).join("; ")}. It counts against the sender, not you, and payment is not recommended until it is resolved.`] : [];
    if (failedOwn.length) {
      setMsg({ tone: "bad", title: `${id} ${correction ? "correction recorded and still blocked" : "recorded and blocked"}`, lines: [...failedOwn.map((c) => c.detail), to ? `It was not sent to ${to}. You can submit a correction.` : null, ...mismatchLine].filter(Boolean) });
    } else if (!next) {
      setMsg({ tone: data.entry.mismatchAgainst ? "bad" : "good", title: data.entry.mismatchAgainst ? `${id} received. Receipt Mismatch raised against ${data.entry.mismatchAgainst}` : `${id} recorded. The chain is complete.`,
        lines: data.entry.mismatchAgainst ? [...failedRecv.map((c) => c.detail), "Your receipt is recorded and does not count against you. Either side can file a dispute with evidence."] : ["All quality checks passed. The receipt was signed and added to the ledger."] });
    } else {
      setMsg({ tone: data.entry.mismatchAgainst ? "bad" : "good",
        title: `${isFarm && !correction ? "Batch " : ""}${id} ${correction ? "corrected" : isFarm ? "registered" : "recorded"} and sent to ${to}`,
        lines: [correction ? "The correction passed every check. The blocked entry stays in the ledger and still counts in your score." : "All quality checks passed. The entry was signed and added to the ledger.", ...mismatchLine] });
    }
    setV({ ...EMPTY });
    router.refresh();
  }

  const gradeField = (
    <label>Grade
      <select name="grade" required value={v.grade} onChange={set("grade")}>
        <option value="" disabled>Select</option>
        {GRADES.map((x) => <option key={x}>{x}</option>)}
      </select>
    </label>
  );
  const receivedField = <label>Received weight in kg<input name="receivedKg" type="number" inputMode="decimal" step="0.01" min="0" required value={v.receivedKg} onChange={set("receivedKg")} /></label>;
  const quantityField = <label>{receipt ? "Received quantity in kg" : "Quantity in kg"}<input name="quantityKg" type="number" inputMode="decimal" step="0.01" min="0" required value={v.quantityKg} onChange={set("quantityKg")} /></label>;
  const defectField = <label>{word} %<input name="defectRate" type="number" inputMode="decimal" step="0.01" min="0" max="100" required value={v.defectRate} onChange={set("defectRate")} /></label>;
  const gsmField = <label>GSM<input name="gsm" type="number" inputMode="decimal" step="0.1" min="0" required value={v.gsm} onChange={set("gsm")} /></label>;

  return (
    <form onSubmit={submit} className="entry-form">
      {correction && (
        <div className="correction-note">
          <strong>Correcting entry {correction.seq}</strong>, which was blocked: {correction.failed.join("; ")}.
          {" "}It recorded grade {correction.values.grade}, {correction.values.quantityKg} kg, {word.toLowerCase()} {correction.values.defectRate}%{correction.values.gsm != null ? `, ${correction.values.gsm} GSM` : ""}.
          {" "}The blocked entry stays in the ledger and in your score; the correction is checked again.
        </div>
      )}
      {(() => {
        // Each check sits in the same column as the field it checks, so it is always right
        // under that field, whatever the screen width.
        const shared = {
          weightRecv: <Gauge title="Weight received" ok={ok.receipt_weight} value={sentRatio == null ? null : sentRatio * 100} min={90} max={110} zone={[100 - wTol, 100 + wTol]} marks={[100 - wTol, 100 + wTol]}
            verdict={sentRatio == null ? `${prev?.quantityKg} kg sent` : `${receipt ? q : r} of ${prev?.quantityKg} kg, ${sentRatio >= 1 ? "+" : ""}${((sentRatio - 1) * 100).toFixed(1)}% ${ok.receipt_weight ? "matches" : "mismatch"}`}
            scale={["-10%", `±${wTol}% matches`, "+10%"]} />,
        };
        const cols = receipt ? [
          { field: gradeField, check: <Ladder title="Grade as declared" ok={ok.receipt_grade} picked={v.grade} allowed={(x) => GRADES.indexOf(x) <= GRADES.indexOf(prev.grade)}
              verdict={!v.grade ? `${prev.grade} declared` : ok.receipt_grade ? `${v.grade} received, ${prev.grade} declared` : `${v.grade} is lower than ${prev.grade} declared`}
              note={`A grade lower than ${prev.grade} is a mismatch`} /> },
          { field: quantityField, check: shared.weightRecv },
          { field: defectField, check: <Gauge title="Defect rate on arrival" ok={ok.receipt_defect} value={d} max={limit * 2} zone={[0, limit]} marks={[limit]}
              verdict={d == null ? `limit ${limit}%` : ok.receipt_defect ? `${d}% within limit` : `${d}% is over the ${limit}% limit`}
              scale={["0%", `limit ${limit}%`, `${limit * 2}%`]} /> },
          { field: gsmField, check: prev.gsm != null && <Gauge title="GSM as declared" ok={ok.receipt_gsm} value={drift == null ? null : drift * 100} max={gTol * 2} zone={[0, gTol]} marks={[gTol]}
              verdict={drift == null ? `${prev.gsm} GSM declared` : `${g} of ${prev.gsm}, ${(drift * 100).toFixed(1)}% ${ok.receipt_gsm ? "matches" : "mismatch"}`}
              scale={["0%", `±${gTol}% matches`, `${gTol * 2}%`]} /> },
        ] : [
          { field: gradeField, check: prev && <Ladder title="Grade cannot improve" ok={ok.grade_consistency} picked={v.grade} allowed={(x) => GRADES.indexOf(x) >= GRADES.indexOf(prev.grade)}
              verdict={!v.grade ? `previous stage ${prev.grade}` : ok.grade_consistency ? `${v.grade} after ${prev.grade} passes` : `${v.grade} after ${prev.grade} fails`}
              note={`${GRADES.filter((x) => GRADES.indexOf(x) >= GRADES.indexOf(prev.grade)).join(", ")} allowed after ${prev.grade}`} /> },
          ...(withReceived ? [{ field: receivedField, check: shared.weightRecv }] : []),
          { field: quantityField, check: prev && <Gauge title="Yield ratio" ok={ok.yield_ratio} value={ratio} max={1.1} zone={[lo, hi]} marks={[lo, hi]}
              verdict={ratio == null ? `${lo} to ${hi} allowed` : `${ratio.toFixed(2)} (${q} kg from ${base} kg) ${ok.yield_ratio ? "passes" : "fails"}`}
              scale={["0", `${lo} to ${hi} allowed`, "1.10"]} /> },
          { field: defectField, check: <Gauge title={`${word} check`} ok={ok.defect_rate} value={d} max={limit * 2} zone={[0, limit]} marks={[limit]}
              verdict={d == null ? `limit ${limit}%` : ok.defect_rate ? `${d}% passes` : `${d}% is over the ${limit}% limit`}
              scale={["0%", `limit ${limit}%`, `${limit * 2}%`]} /> },
          ...(!isFarm ? [{ field: gsmField, check: prev?.gsm != null && <Gauge title="GSM match" ok={ok.gsm_match} value={drift == null ? null : drift * 100} max={drTol * 2} zone={[0, drTol]} marks={[drTol]}
              verdict={drift == null ? `previous ${prev.gsm} GSM` : `${prev.gsm} to ${g}, ${(drift * 100).toFixed(1)}% ${ok.gsm_match ? "passes" : "fails"}`}
              scale={["0%", `limit ${drTol}%`, `${drTol * 2}%`]} /> }] : []),
        ];
        return (
          <div className="entry-grid" aria-label="Fields, each with its quality check, updated as you type">
            {cols.map((c, i) => <div key={i} className="entry-col">{c.field}{c.check || null}</div>)}
          </div>
        );
      })()}
      {withReceived && <p className="muted small field-note">Received weight is what arrived from {sender}, filled in with the {prev.quantityKg} kg they declared. Change it if your scale shows a different weight. Yield is measured from what arrived.</p>}
      {next && <div className="entry-send"><ReceiverPicker receivers={receivers} value={v.receiverId} onChange={(id) => setV({ ...v, receiverId: id })} roleLabel={nextLabel} /></div>}

      <div className="form-foot">
        <button disabled={busy || (next && !receivers.length)}>{busy ? "Checking" : correction ? "Submit correction" : !next ? "Record receipt" : batchId ? "Record and send" : "Register and send"}</button>
        <span className={`small verdict ${ownFails.length || recvFails.length ? "is-bad" : allIn ? "is-ok" : ""}`} aria-live="polite">
          {ownFails.length ? `This entry would be blocked: ${ownFails.map((c) => names[c.rule] || c.rule).join(", ")}. It would still be recorded and would lower your score.${recvFails.length ? ` A Receipt Mismatch would also be raised against ${sender}.` : ""}`
            : recvFails.length ? (receipt
              ? `This receipt does not match what ${sender} sent. Recording it raises a Receipt Mismatch against ${sender}: it counts against the sender, not you, and payment is not recommended.`
              : `The weight received differs from what ${sender} sent. A Receipt Mismatch will be raised against ${sender}. It does not block your entry or count against you.`)
            : allIn ? `${checks.length === 1 ? "The check passes" : `All ${checks.length} checks pass`}. ${next ? `Only the ${nextLabel} you choose can record the next stage.` : "Recording receipt completes the chain."}`
            : "Checks update as you type. The server runs the same checks before signing."}
        </span>
      </div>
      {msg && (
        <div className={`alert alert-${msg.tone}`} role="status">
          <strong>{msg.title}</strong>
          {msg.lines.map((l, i) => <p key={i}>{l}</p>)}
        </div>
      )}
    </form>
  );
}
