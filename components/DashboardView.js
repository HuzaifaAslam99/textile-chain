import Link from "next/link";
import { STAGES, ROLE_LABELS } from "@/lib/stages";
import EntryForm from "./EntryForm";
import { BandChip, CertChip, JourneyBar, ScoreMeter, SplitBar, ScoreScale, RangeBar, ChainPath, kg, day } from "./Viz";
import { ago } from "@/lib/insights";
import { DASHBOARD_SUB } from "@/lib/copy";

const SUB = DASHBOARD_SUB;

// The reliability score, shown in the indigo band at the top of the dashboard.
function BandScore({ actorId, score, band, change, previous }) {
  const n = score?.score ?? null;
  return (
    <section className="band-score" aria-labelledby="band-score-title">
      <div className="band-score-head"><h2 id="band-score-title">Reliability score</h2><BandChip band={band} /></div>
      <div className="band-score-figure">
        <span className="band-score-num">{n ?? "-"}</span>
        <span className="band-score-sub">out of 100{change != null && change !== 0 && <><br /><span className={change > 0 ? "up" : "down"}>{change > 0 ? "Up" : "Down"} {Math.abs(change)}</span> from {previous}</>}</span>
      </div>
      <ScoreScale score={n} previous={change ? previous : null} />
      <dl className="band-score-facts">
        {score?.total ? <div><dt>Records in your favour</dt><dd>{score.passed} of {score.total}</dd></div> : <div><dt>Starting score: the average across all accounts, until you have records</dt><dd /></div>}
        {score?.upheldDisputes > 0 && <div className="is-bad"><dt>{score.upheldDisputes === 1 ? "Upheld dispute" : "Upheld disputes"} against you</dt><dd>{score.upheldDisputes}</dd></div>}
        {score?.receiptMismatches > 0 && <div className="is-bad"><dt>{score.receiptMismatches === 1 ? "Receipt mismatch" : "Receipt mismatches"} against you</dt><dd>{score.receiptMismatches}</dd></div>}
      </dl>
      <Link href={`/actors/${actorId}`} className="band-link">See how the score was worked out</Link>
    </section>
  );
}

function WaitingCard({ waiting, current, myStage, role }) {
  const prevLabel = STAGES[myStage - 1].label.toLowerCase();
  return (
    <div className="card">
      <div className="card-head"><h2>Waiting for you</h2><span className="card-figure">{waiting.length}</span></div>
      {waiting.length === 0
        ? <p className="muted small">Nothing waiting. A batch appears here when the {prevLabel} sends it to you by name.</p>
        : (
          <ul className="waiting-list">
            {waiting.map((w) => (
              <li key={w.batchId} className={current?.batchId === w.batchId ? "is-current" : ""}>
                <div>
                  <div className="mono">{w.batchId}</div>
                  <div className="muted small">{w.prev ? `from ${w.prev.name}, grade ${w.prev.grade}, ${kg(w.prev.quantityKg)}` : "previous stage not found"}</div>
                </div>
                {current?.batchId === w.batchId ? <span className="small muted">Selected</span> : <Link href={`/dashboard/${role}?batch=${w.batchId}#record`} className="small">Record</Link>}
              </li>
            ))}
          </ul>
        )}
    </div>
  );
}

function YieldCard({ yieldAvg, range, myStage, rows = [] }) {
  const pct = yieldAvg ? Math.round(yieldAvg.value * 100) : null;
  const recent = rows.filter((r) => r.yield != null).slice(0, 5);
  const max = Math.max(range[1] * 1.2, ...recent.map((r) => r.yield * 1.05));
  const at = (v) => `${Math.min(100, (v / max) * 100)}%`;
  return (
    <div className="card">
      <div className="card-head"><h2>Conversion yield</h2>{pct != null && <span className="card-figure">{pct}%</span>}</div>
      {pct != null && <RangeBar value={yieldAvg.value} lo={range[0]} hi={range[1]} label={`Average yield ${pct}%, allowed ${Math.round(range[0] * 100)}% to ${Math.round(range[1] * 100)}%`} />}
      {recent.length > 1 && (
        <ul className="yield-list" aria-label="Yield of your latest entries">
          {recent.map((r) => (
            <li key={`${r.batchId}-${r.seq}`}>
              <Link href={`/batches/${r.batchId}`} className="mono">{r.batchId.slice(-5)}</Link>
              <span className="yield-track"><span className="yield-zone" style={{ left: at(range[0]), width: `calc(${at(range[1])} - ${at(range[0])})` }} /><span className={`yield-fill ${r.yield < range[0] || r.yield > range[1] ? "is-bad" : ""}`} style={{ width: at(r.yield) }} /></span>
              <span className="yield-num">{r.yield.toFixed(2)}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="muted small">{yieldAvg ? `Average output from input over your last ${yieldAvg.count} ${yieldAvg.count === 1 ? "entry" : "entries"}. ` : "Shown after your first entry: output divided by what the previous stage sent. "}Above {Math.round(range[1] * 100)}% means more {myStage === 1 ? "yarn and fabric than the cotton could give" : "output than the input could give"}.</p>
    </div>
  );
}

function Activity({ items, wide }) {
  return (
    <div className={`card ${wide ? "feed-wide" : ""}`}>
      <div className="card-head"><h2>Recent activity</h2></div>
      {items.length === 0 ? <p className="muted small">Nothing yet. Your entries and what happens to your batches downstream appear here.</p> : (
        <ul className="feed">
          {items.map((a, i) => (
            <li key={i} className={`feed-${a.tone}`}>
              <div className="feed-body"><div className="feed-title">{a.title}</div><div className="muted small">
                {a.kind === "score" ? <>{a.detail}{a.batchId && <>, <Link href={`/batches/${a.batchId}`} className="mono">{a.batchId}</Link></>}</>
                  : <><Link href={`/batches/${a.batchId}`} className="mono">{a.batchId}</Link>{a.detail.slice(a.batchId.length)}</>}
              </div></div>
              <div className="feed-when">{ago(a.at)}</div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function SupplierTable({ suppliers, myStage }) {
  const who = ROLE_LABELS[STAGES[myStage - 1].role];
  return (
    <section className="card">
      <div className="card-head"><h2>Supplying {who.toLowerCase()}s</h2><span className="muted small">Ranked by reliability score from the ledger</span></div>
      {suppliers.length === 0 ? <p className="muted small">No {who.toLowerCase()} has sent you a batch yet.</p> : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>{who}</th><th className="num">Lots sent to you</th><th className="num">Blocked on the way</th><th className="num">Passed first time</th><th className="num">Failed checks</th><th>Score</th><th>Band</th></tr></thead>
            <tbody>
              {suppliers.map((s) => (
                <tr key={s.actorId}>
                  <td><Link href={`/actors/${s.actorId}`}>{s.name}</Link><div className="muted small">{s.actorId}{s.verified ? ", verified" : ", not verified"}</div></td>
                  <td className="num">{s.sent}<div className="muted small">{kg(s.kg)}</div></td>
                  <td className={`num ${s.blockedToYou ? "bad-text" : ""}`}>{s.blockedToYou}</td>
                  <td className="num">{s.firstTime == null ? "-" : `${s.firstTime}%`}</td>
                  <td className="num">{s.failed}</td>
                  <td><ScoreMeter score={s.score} /></td>
                  <td><BandChip band={s.band} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

// FR10.3: blocked entries this actor can correct.
function CorrectionsCard({ corrections, role, correcting, canTrade = true }) {
  if (!corrections.length) return null;
  const one = corrections.length === 1;
  return (
    <section className="banner banner-bad corrections">
      <div>
        <strong>{canTrade ? (one ? "A blocked entry can be corrected." : `${corrections.length} blocked entries can be corrected.`) : (one ? "A blocked entry is waiting for a correction." : `${corrections.length} blocked entries are waiting for a correction.`)}</strong>
        {" "}The blocked entry stays in the ledger and in your score; a correction is checked again and, if it passes, sends the batch on.
        {!canTrade && " You can correct it once your account is verified."}
        <ul>
          {corrections.map((c) => (
            <li key={c.batchId}><span className="mono">{c.batchId}</span>: {c.failed.join("; ")}
              {!canTrade ? null : correcting?.batchId === c.batchId ? <span className="muted"> (open below)</span> : <> <Link href={`/dashboard/${role}?correct=${c.batchId}#record`}>Correct it</Link></>}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function CorrectionSection({ correcting, receivers, rules }) {
  const st = STAGES[correcting.stage];
  return (
    <section className="card" id="record">
      <div className="card-head">
        <div><h2>Correct <span className="mono">{correcting.batchId}</span></h2>
          <p className="muted small">{st.label} entry {correcting.seq} was blocked. Enter the corrected values; they are checked again before the batch can move on.</p></div>
        <Link href={`/batches/${correcting.batchId}`} className="small">See the batch's chain</Link>
      </div>
      <EntryForm key={`c-${correcting.batchId}`} batchId={correcting.batchId} stage={correcting.stage} prev={correcting.prev} receivers={receivers} rules={rules} correction={correcting} />
    </section>
  );
}

function RecordSection({ current, myStage, receivers, role, rules }) {
  const prevLabel = STAGES[myStage - 1].label.toLowerCase();
  if (!current) return null;
  const p = current.prev;
  return (
    <section className="card" id="record">
      <div className="card-head">
        <div>
          <h2>{myStage === STAGES.length - 1 ? "Record receipt of" : "Record"} <span className="mono">{current.batchId}</span></h2>
          {p && <p className="muted small">The {prevLabel} ({p.name}) recorded grade {p.grade}, {kg(p.quantityKg)}{p.gsm != null ? `, ${p.gsm} GSM` : ""}, {myStage === 1 ? "trash content" : "defect rate"} {p.defectRate}%. Every check below updates as you type.</p>}
        </div>
        <Link href={`/batches/${current.batchId}`} className="small">See the batch's chain</Link>
      </div>
      <EntryForm key={current.batchId} batchId={current.batchId} stage={myStage} prev={p} receivers={receivers} rules={rules} />
    </section>
  );
}

function EntriesTable({ rows, myStage }) {
  const farm = myStage === 0, imp = myStage === STAGES.length - 1;
  return (
    <section className="card">
      <div className="card-head"><h2>{farm ? "My lots" : imp ? "Certificates" : "Your recent entries"}</h2><span className="muted small">{imp ? "Payment status recalculated from the ledger each time this page opens" : "Each batch's journey through the four stages"}</span></div>
      {rows.length === 0 ? <p className="muted small">{farm ? "You haven't registered a lot yet." : "You haven't recorded an entry yet."}</p> : (
        <div className="table-wrap">
          <table>
            <thead><tr>
              <th>Batch</th>{!farm && <th>From</th>}<th>Grade</th><th className="num">Quantity</th>{!farm && <th className="num">Yield</th>}
              <th className="num">{farm ? "Trash" : "Defects"}</th>{!farm && <th className="num">GSM</th>}
              {!imp && <th>Sent to</th>}{imp ? <th>Chain</th> : <th>Journey</th>}<th>{imp ? "Payment status" : "Status"}</th>{imp && <th><span className="sr-only">Certificate</span></th>}
            </tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={`${r.batchId}-${r.seq}`}>
                  <td><Link href={`/batches/${r.batchId}`} className="mono">{r.batchId}</Link><div className="muted small">{day(r.timestamp)}{r.correctionOf != null ? `, correction of entry ${r.correctionOf}` : ""}</div></td>
                  {!farm && <td>{r.fromName}{imp && r.origin && <div className="muted small">cotton from {r.origin}</div>}</td>}
                  <td>{r.grade}</td>
                  <td className="num">{kg(r.quantityKg)}</td>
                  {!farm && <td className="num">{r.yield == null ? "-" : r.yield.toFixed(2)}</td>}
                  <td className={`num ${r.passed ? "" : "bad-text"}`}>{r.defectRate}%</td>
                  {!farm && <td className="num">{r.gsm ?? "-"}</td>}
                  {!imp && <td>{r.passed && r.receiverId ? <Link href={`/actors/${r.receiverId}`}>{r.receiverName}</Link> : <span className="muted">{r.passed ? "No receiver named" : "Not sent"}</span>}</td>}
                  {imp ? <td className={r.intact ? "" : "bad-text"}>{r.intact ? `${r.entries} of ${r.entries} intact` : "Broken"}</td> : <td><JourneyBar journey={r.journey} /></td>}
                  <td><CertChip status={r.certStatus} batchStatus={r.batchStatus} passed={r.passed} />{r.mismatchAgainst && <div className="small bad-text">Mismatch against {r.mismatchName}</div>}</td>
                  {imp && <td><Link href={`/certificate/${r.batchId}`}>Open</Link></td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

// Verified-only trading: shown in place of the register and record forms until the account is verified.
export function VerifyFirst({ status, myStage }) {
  const text = {
    pending: "Your details and documents are waiting for an administrator's review. Once your account is approved, you can record and send batches here.",
    rejected: "Your verification was rejected. Open Account verification to see the reason, correct your details or documents, and submit them again.",
  }[status] || `Send your details and documents from Account verification. Once an administrator approves them, you can ${myStage === 0 ? "register cotton lots and send them to a textile mill" : "record the batches sent to you and send them on"}.`;
  return (
    <section className="card verify-first">
      <div className="card-head"><h2>Verify your account to start trading</h2>
        <span className={`tag tag-${status === "pending" ? "warn" : status === "rejected" ? "bad" : "neutral"}`}>{status === "pending" ? "Waiting for review" : status === "rejected" ? "Rejected" : "Not verified"}</span></div>
      <p className="muted">{text} Only verified accounts can register, record, send or receive batches, so every business in a chain has been checked.</p>
      <p style={{ margin: 0 }}><Link className="btn" href="/account">{status === "rejected" ? "See the reason" : "Open Account verification"}</Link></p>
    </section>
  );
}

// The three or four figures in the band, by role.
function bandStats(role, myStage, data) {
  const rows = data.rows || [];
  const cleared = rows.filter((r) => r.certStatus === "cleared").length;
  if (myStage === 0) return [
    { label: "lots registered", value: data.counts.lots },
    { label: "kg recorded", value: Math.round(data.counts.kg).toLocaleString("en-US") },
    { label: "reached the importer", value: data.counts.complete, of: data.counts.lots || null },
  ];
  if (role === "importer") return [
    { label: "waiting for you", value: data.waiting.length },
    { label: "cleared for payment", value: data.certCounts.cleared },
    { label: "payment not recommended", value: data.certCounts.notRecommended },
  ];
  return [
    { label: "waiting for you", value: data.waiting.length },
    { label: "conversion yield", value: data.yieldAvg ? `${Math.round(data.yieldAvg.value * 100)}%` : "-" },
    { label: "cleared for payment", value: cleared, of: rows.length || null },
  ];
}

export default function DashboardView({ session, data, verification = "verified" }) {
  const { myStage } = data;
  const canTrade = verification === "verified";
  const role = session.role;
  const first = session.name.split(" ")[0];
  return (
    <div className="page">
      <header className="page-head band-dash">
        <div className="band-main">
          <ChainPath stages={STAGES} at={myStage} />
          <div>
            <h1>{myStage === 0 ? `Welcome back, ${first}` : session.name}</h1>
            <p className="muted">{SUB[role]}</p>
          </div>
          <dl className="band-stats">
            {bandStats(role, myStage, data).map((st) => <div key={st.label}><dt>{st.label}</dt><dd>{st.value}{st.of != null && <span> of {st.of}</span>}</dd></div>)}
          </dl>
          {canTrade && (myStage === 0 || data.current) && (
            <div className="head-actions">
              {myStage === 0 ? <a href="#register" className="btn">Register a lot</a> : <a href="#record" className="btn">Record {data.current.batchId}</a>}
            </div>
          )}
        </div>
        <BandScore actorId={session.actorId} score={data.score} band={data.band} change={data.change} previous={data.previous} />
      </header>

      {role === "importer" && data.blockedToMe.map((b) => (
        <div key={b.batchId} className="banner banner-bad" role="alert">
          <div><strong>Quality alert: a batch for you was blocked.</strong> <span className="mono">{b.batchId}</span> was stopped at {b.name} ({STAGES[b.stage].label.toLowerCase()}): {b.reason}. It was not sent and payment is not recommended.</div>
          <Link href={`/batches/${b.batchId}`}>See the reason</Link>
        </div>
      ))}

      {role === "importer" && data.certCounts.invalid > 0 && (
        <div className="banner banner-bad" role="alert"><div><strong>{data.certCounts.invalid} {data.certCounts.invalid === 1 ? "record failed" : "records failed"} the integrity check.</strong> A chain was changed after it was signed, so its certificate is revoked.</div></div>
      )}

      <section className="grid-2">
        {myStage === 0 ? (
          <>
            <div className="card">
              <div className="card-head"><h2>Lots by outcome</h2><span className="card-figure">{data.counts.lots}</span></div>
              <SplitBar label="Lots by outcome" parts={[
                { n: data.counts.complete, tone: "good", label: "reached the importer" },
                { n: data.counts.progress, tone: "soft", label: "in progress" },
                { n: data.counts.blockedLater, tone: "warn", label: "blocked downstream" },
                { n: data.counts.blockedHere, tone: "bad", label: "blocked at the farm" },
              ]} />
            </div>
            <div className="card">
              <div className="card-head"><h2>Where your cotton went</h2></div>
              {data.destinations.length === 0 ? <p className="muted small">No lot has been sent yet.</p> : (
                <ul className="dest">
                  {data.destinations.map((d) => (
                    <li key={d.actorId}>
                      <div className="dest-row"><Link href={`/actors/${d.actorId}`}>{d.name}</Link><span>{kg(d.kg)}</span></div>
                      <div className="bar"><span style={{ width: `${Math.round((d.kg / data.destinations[0].kg) * 100)}%` }} /></div>
                      <div className="muted small">{d.lots} {d.lots === 1 ? "lot" : "lots"}, {d.received === d.lots ? "all received" : `${d.lots - d.received} waiting for the mill`}</div>
                    </li>
                  ))}
                </ul>
              )}
              {data.notSentKg > 0 && <p className="muted small">{kg(data.notSentKg)} in blocked lots was not sent.</p>}
            </div>
          </>
        ) : (
          <>
            {data.waiting.length > 0 && <WaitingCard waiting={data.waiting} current={data.current} myStage={myStage} role={role} />}
            {role !== "importer" && <YieldCard yieldAvg={data.yieldAvg} range={data.yieldRange} myStage={myStage} rows={data.rows} />}
            {(role === "importer" || !data.waiting.length) && <Activity items={data.activity} />}
          </>
        )}
      </section>

      <CorrectionsCard corrections={data.corrections} role={role} correcting={data.correcting} canTrade={canTrade} />
      {canTrade && data.correcting && <CorrectionSection correcting={data.correcting} receivers={data.receivers} rules={data.rules} />}

      {!canTrade ? (
        myStage === 0 ? <section className="grid-split"><VerifyFirst status={verification} myStage={myStage} /><Activity items={data.activity} /></section> : <VerifyFirst status={verification} myStage={myStage} />
      ) : myStage === 0 ? (
        <section className="grid-split">
          <div className="card" id="register">
            <div className="card-head"><div><h2>Register a cotton lot</h2><p className="muted small">The lot is checked, signed with your key and added to the ledger before it is sent. The batch ID is created for you.</p></div></div>
            <EntryForm stage={0} receivers={data.receivers} rules={data.rules} />
          </div>
          <Activity items={data.activity} />
        </section>
      ) : !data.correcting && <RecordSection current={data.current} myStage={myStage} receivers={data.receivers} role={role} rules={data.rules} />}

      <EntriesTable rows={data.rows} myStage={myStage} />

      {myStage > 0 && <SupplierTable suppliers={data.suppliers} myStage={myStage} />}
      {myStage > 0 && role !== "importer" && data.waiting.length > 0 && <Activity items={data.activity} wide />}
    </div>
  );
}
