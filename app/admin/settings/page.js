import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { getSettings, systemEntries } from "@/lib/platform";
import { FIELDS, fieldValue } from "@/lib/settings";
import SettingsForm from "@/components/SettingsForm";

export const dynamic = "force-dynamic";
const when = (t) => new Date(t).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const show = (f, v) => (f.unit === "pct" ? `${Math.round(v * 10000) / 100}%` : f.unit === "%" ? `${v}%` : String(v));

// FR14.5: the administrator changes thresholds. Each change is a signed entry in
// the platform ledger with the administrator's ID and reason, and applies to new
// entries only: every recorded check keeps the limit it was judged against.
export default async function SettingsPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.role !== "admin") redirect(`/dashboard/${session.role}`);
  const [settings, history] = await Promise.all([getSettings(), systemEntries({ "event.type": "settings_change" }, 20)]);
  const byKey = Object.fromEntries(FIELDS.map((f) => [f.key, f]));
  const values = Object.fromEntries(FIELDS.map((f) => [f.key, fieldValue(settings, f)]));
  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="kicker">Administrator</p>
          <h1>Rules and thresholds</h1>
          <p className="muted">The limits every entry is checked against, and the parameters of the Reliability Score. A change applies to new entries only, and is written to the ledger with your ID and the reason you give.</p>
        </div>
      </header>
      <SettingsForm fields={FIELDS} values={values} />
      <section className="card">
        <div className="card-head"><h2>Changes on the ledger</h2><span className="muted small">Signed entries in the platform ledger, newest first</span></div>
        {history.length === 0 ? <p className="muted small">The defaults are in force; no change has been made yet.</p> : (
          <ul className="feed">
            {history.map((h) => (
              <li key={h.seq} className="feed-info">
                <div className="feed-body">
                  <div className="feed-title">{h.event.changes.map((c) => `${byKey[c.key]?.label || c.key}: ${show(byKey[c.key] || {}, c.from)} to ${show(byKey[c.key] || {}, c.to)}`).join("; ")}</div>
                  <div className="muted small">Reason: {h.event.reason}. By {h.actorId}, ledger entry {h.seq}, <span className="mono">{h.hash.slice(0, 12)}…</span></div>
                </div>
                <div className="feed-when">{when(h.timestamp)}</div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
