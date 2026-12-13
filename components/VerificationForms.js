"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { tabHeaders } from "@/lib/tab";
import { basedOf, BASED, DETAIL_FIELDS, DOC_KINDS, DOC_GROUPS, MAX_DOC_BYTES } from "@/lib/documents";

const INTRO = {
  farmer: "Type them exactly as they appear on your documents. The administrator compares them with the documents.",
  pakistan: "Type them exactly as they appear on your documents. The administrator compares them with the documents and with FBR's online taxpayer records for your NTN.",
  abroad: "Type them exactly as they appear on your documents. The administrator compares them with the documents and with the official business register of your country.",
};
// Number boxes: drop anything but digits, spaces and dashes as it is typed (a + is kept on phone numbers).
const NUMERIC = {
  cnic: { clean: /[^\d\s-]/g, max: 15 }, ntn: { clean: /[^\d\s-]/g, max: 15 },
  mobile: { clean: /[^\d\s+-]/g, max: 16 }, phone: { clean: /[^\d\s+-]/g, max: 20 },
};
const tidy = (key, value) => (NUMERIC[key] ? value.replace(NUMERIC[key].clean, "") : value);
const day = (d) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Karachi" });
const sentence = (s) => s.charAt(0).toLowerCase() + s.slice(1);
const fileProblem = (file) => (file.size === 0 ? "The file is empty. Choose a JPG, PNG, WebP or PDF file" : file.size > MAX_DOC_BYTES ? "This file is over 5 MB" : null);

async function send(url, init) {
  const res = await fetch(url, { ...init, headers: { ...(init.headers || {}), ...tabHeaders() } });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, data };
}

// FR9.5: the account holder's details and documents in one form, sent to the administrator
// with one button. The button saves the details, uploads any chosen files and then sends the
// account for review; if something is still missing it saves what was given and says what is left.
export default function VerificationForms({ role, status: initialStatus, details, documents: initialDocs, locked: verifiedLock }) {
  const router = useRouter();
  const [status, setStatus] = useState(initialStatus);
  const pending = status === "pending";
  // Frozen once verified, and while waiting for review.
  const locked = verifiedLock || pending;
  const [based, setBased] = useState(basedOf(role, details));
  const allKeys = [...new Set([...DETAIL_FIELDS(role, "pakistan"), ...DETAIL_FIELDS(role, "abroad")].map((f) => f.key))];
  const [v, setV] = useState(Object.fromEntries(allKeys.map((k) => [k, details?.[k] ?? ""])));
  const [savedFor, setSavedFor] = useState(details?.updatedAt ? basedOf(role, details) : null);
  const [savedValues, setSavedValues] = useState(Object.fromEntries(allKeys.map((k) => [k, details?.[k] ?? ""])));
  const [docs, setDocs] = useState(initialDocs);
  const [chosen, setChosen] = useState({});
  const [fileErrors, setFileErrors] = useState({});
  const [reset, setReset] = useState(0);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const fields = DETAIL_FIELDS(role, based);
  const chosenKinds = Object.keys(chosen).filter((k) => chosen[k]);

  function choose(kind, file) {
    setMsg(null);
    setFileErrors((e) => ({ ...e, [kind]: file ? fileProblem(file) : null }));
    setChosen((c) => ({ ...c, [kind]: file || null }));
  }

  async function submit(e) {
    e.preventDefault();
    if (chosenKinds.some((k) => fileErrors[k])) return setMsg({ tone: "bad", text: "Choose another file where a file is marked above." });
    setBusy(true); setMsg(null);

    // 1. Details
    const body = { ...Object.fromEntries(fields.map((f) => [f.key, v[f.key]])), ...(role === "importer" ? { based } : {}) };
    const detailsGiven = fields.some((f) => String(v[f.key] ?? "").trim());
    let detailsError = null;
    if (detailsGiven) {
      const r = await send("/api/account/details", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (r.ok) {
        const clean = Object.fromEntries(fields.map((f) => [f.key, r.data.details?.[f.key] ?? v[f.key]]));
        setV((cur) => ({ ...cur, ...clean }));
        setSavedValues((cur) => ({ ...cur, ...clean }));
        setSavedFor(based);
      }
      else detailsError = r.data.error || "Your details were not saved";
    }

    // 2. Files
    const failed = {};
    let latest = null;
    for (const kind of chosenKinds) {
      const form = new FormData();
      form.set("kind", kind);
      form.set("file", chosen[kind]);
      try {
        const r = await send("/api/account/documents", { method: "POST", body: form });
        if (r.ok) latest = r.data.documents; else failed[kind] = r.data.error || "Upload failed";
      } catch { failed[kind] = "Upload failed. Check your connection and try again"; }
    }
    if (latest) setDocs(latest);
    setFileErrors(failed);
    setChosen({});
    setReset((n) => n + 1);

    // 3. Send for review, only if everything above went through
    if (detailsError || Object.keys(failed).length) {
      setBusy(false);
      router.refresh();
      return setMsg({ tone: "bad", text: [detailsError, Object.keys(failed).length && "A file could not be uploaded; see the message under it."].filter(Boolean).join(" ") + " Nothing was sent for review." });
    }
    const r = await send("/api/account/submit", { method: "POST" });
    setBusy(false);
    router.refresh();
    if (r.ok) { setStatus("pending"); return setMsg({ tone: "good", text: "Sent for review. An administrator will approve your account or tell you what to change." }); }
    setMsg({ tone: "bad", text: `${detailsGiven || chosenKinds.length ? "Saved. " : ""}${r.data.error || "Not sent for review"}.` });
  }

  async function withdraw() {
    setBusy(true); setMsg(null);
    const r = await send("/api/account/withdraw", { method: "POST" });
    setBusy(false);
    router.refresh();
    if (!r.ok) return setMsg({ tone: "bad", text: r.data.error || "Not withdrawn" });
    setStatus("unverified");
    setMsg({ tone: "good", text: "Withdrawn from review. Make your changes, then submit for review again." });
  }

  return (
    <form onSubmit={submit} className="account-verification">
      <section className="card">
        {role === "importer" && (
          <fieldset className="based-choice" disabled={locked}>
            <legend>Where is your business registered?</legend>
            <div className="based-options">
              {Object.entries(BASED).map(([key, label]) => (
                <label key={key} className={`based-option${based === key ? " is-on" : ""}`}>
                  <input type="radio" name="based" value={key} checked={based === key} onChange={() => setBased(key)} />
                  <span><strong>{label}</strong><span className="muted small">{key === "pakistan" ? "CNIC and NTN, checked on FBR" : "Passport and your company's registration certificate"}</span></span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <div className="card-head"><div><h2>Your details</h2><p className="muted small">{role === "farmer" ? INTRO.farmer : INTRO[based]}</p></div>
          {(() => {
            const typed = fields.some((f) => String(v[f.key] ?? "").trim() !== String(savedValues[f.key] ?? "").trim()) || (savedFor !== null && savedFor !== based);
            const t = typed ? { tone: "warn", text: "Not saved yet" } : savedFor === based ? { tone: "good", text: "Saved" } : { tone: "neutral", text: "Missing" };
            return <span className={`tag tag-${t.tone}`}>{t.text}</span>;
          })()}</div>
        <div className="fields">
          {fields.map((f) => (
            <label key={f.key}>{f.label}
              <input name={f.key} disabled={locked} type={f.type === "number" ? "number" : "text"} step={f.type === "number" ? "0.01" : undefined}
                inputMode={f.key === "phone" ? "tel" : NUMERIC[f.key] ? "numeric" : undefined} maxLength={NUMERIC[f.key]?.max}
                placeholder={f.placeholder} value={v[f.key]} onChange={(e) => setV({ ...v, [f.key]: tidy(f.key, e.target.value) })} autoComplete="off"
                aria-describedby={f.hint ? `hint-${f.key}` : undefined} />
              {f.hint && <span id={`hint-${f.key}`} className="field-hint">{f.hint}</span>}
            </label>
          ))}
        </div>
      </section>

      <div className="doc-grid">
        {DOC_GROUPS(role, based).map((g) => {
          const have = g.kinds.filter((k) => docs.some((d) => d.kind === k)).length;
          const picked = g.kinds.filter((k) => chosen[k] && !fileErrors[k]).length;
          const ready = g.kinds.filter((k) => (chosen[k] && !fileErrors[k]) || docs.some((d) => d.kind === k)).length;
          // Chosen files are shown as chosen until the button sends them.
          const tag = picked > 0
            ? { tone: "warn", text: ready === g.kinds.length ? "Chosen, not sent yet" : `${ready} of ${g.kinds.length} chosen` }
            : have === g.kinds.length ? { tone: "good", text: "Uploaded" }
            : { tone: "neutral", text: g.kinds.length > 1 ? `${have} of ${g.kinds.length} uploaded` : "Missing" };
          return (
            <div key={g.title} className="card">
              <div className="card-head"><h2>{g.title}</h2><span className={`tag tag-${tag.tone}`}>{tag.text}</span></div>
              <p className="muted small" style={{ margin: 0 }}>{g.help}</p>
              {g.kinds.map((kind) => {
                const doc = docs.find((d) => d.kind === kind);
                return (
                  <div key={kind} className="doc-slot">
                    {g.kinds.length > 1 && <div className="doc-slot-head"><strong>{DOC_KINDS[kind].label}</strong> <span className="muted small">{sentence(DOC_KINDS[kind].help)}</span></div>}
                    {doc && <p className="small" style={{ margin: 0 }}><a href={`/api/documents/${doc.hash}`} target="_blank" rel="noreferrer">{doc.fileName}</a> <span className="muted">({Math.round(doc.size / 1024)} KB, {day(doc.uploadedAt)})</span></p>}
                    {!locked && (
                      <label className="small">{doc ? `Replace ${DOC_KINDS[kind].label}` : `Choose ${DOC_KINDS[kind].label}`}
                        <input key={`${kind}-${reset}`} type="file" name={`doc-${kind}`} accept="image/jpeg,image/png,image/webp,application/pdf"
                          onChange={(e) => choose(kind, e.target.files?.[0])} aria-invalid={Boolean(fileErrors[kind])} aria-describedby={fileErrors[kind] ? `err-${kind}` : undefined} />
                      </label>
                    )}
                    {fileErrors[kind] && <p id={`err-${kind}`} className="small bad-text" role="alert" style={{ margin: 0 }}>{fileErrors[kind]}</p>}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>

      {!verifiedLock && (
        <div className="form-foot account-verification-foot">
          {pending
            ? <button type="button" className="btn-secondary" disabled={busy} onClick={withdraw}>{busy ? "Withdrawing" : "Withdraw to edit"}</button>
            : <button disabled={busy}>{busy ? "Sending" : "Submit for review"}</button>}
          {msg ? <span className={`small ${msg.tone === "bad" ? "bad-text" : "tone-good"}`} role={msg.tone === "bad" ? "alert" : "status"}>{msg.text}</span>
            : <span className="muted small">{pending ? "Your details and documents are locked while an administrator reviews them. To change something, withdraw the request, then submit again." : "Saves your details and any chosen files, then sends everything to the administrator."}</span>}
        </div>
      )}
    </form>
  );
}
