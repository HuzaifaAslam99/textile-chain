"use client";
// Loading screens that mirror each page: the same cards, headings and labels as
// the real page, with grey placeholders only where data from the ledger goes.
import { useParams } from "next/navigation";
import { STAGES, ROLE_LABELS, stageForRole } from "@/lib/stages";
import { DASHBOARD_SUB } from "@/lib/copy";

const L = ({ w = "100%", h = 12, style }) => <span className="sk" style={{ display: "block", width: w, height: h, ...style }} />;
const Ring = ({ size = 124 }) => <span className="sk" style={{ display: "block", width: size, height: size, borderRadius: "50%", flex: "none" }} />;
const Chip = ({ w = 110 }) => <span className="sk" style={{ display: "inline-block", width: w, height: 24 }} />;

function Card({ title, note, children, className = "" }) {
  return (
    <div className={`card ${className}`}>
      <div className="card-head"><h2>{title}</h2>{note && <span className="muted small">{note}</span>}</div>
      {children}
    </div>
  );
}

function RingCard({ title, size = 124, foot }) {
  return (
    <Card title={title}>
      <div className="score-row"><Ring size={size} /><div className="score-facts" style={{ flex: 1 }}><Chip /><L w="85%" /><L w="60%" /></div></div>
      {foot && <div className="card-foot">{foot}</div>}
    </Card>
  );
}

function Table({ headers, rows = 3 }) {
  return (
    <div className="table-wrap">
      <table>
        <thead><tr>{headers.map((h) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>
          {Array.from({ length: rows }, (_, r) => (
            <tr key={r}>{headers.map((h, i) => <td key={h}>{h === "Journey" ? <><div className="journey-bars">{[0, 1, 2, 3].map((k) => <span key={k} className="seg" />)}</div><L w="70%" h={10} style={{ marginTop: 6 }} /></> : <L w={i === 0 ? 130 : "70%"} />}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Feed({ n = 4 }) {
  return (
    <ul className="feed">
      {Array.from({ length: n }, (_, i) => <li key={i} className="feed-sk"><div className="feed-body"><L w="70%" /><L w="50%" h={10} style={{ marginTop: 6 }} /></div><L w={48} h={10} /></li>)}
    </ul>
  );
}

function Field({ label }) {
  return <label>{label}<span className="sk sk-input" /></label>;
}

function Gauge({ title }) {
  return (
    <div className="gauge gauge-idle">
      <div className="gauge-head"><span className="gauge-title">{title}</span></div>
      <div className="gauge-track sk-track" />
      <L w="100%" h={10} />
    </div>
  );
}

const BANDS_TEXT = "Bands: 85 and above Highly Reliable, 60 to 84 Consistent, below 60 Needs Review.";

export function DashboardSkeleton() {
  const { role } = useParams();
  const myStage = stageForRole(role);
  if (myStage < 0) return <div className="page skeleton" aria-busy="true"><header className="page-head"><div><p className="kicker">Administrator</p><L w={320} h={30} /></div></header></div>;
  const stage = STAGES[myStage];
  const imp = myStage === STAGES.length - 1;
  const farm = myStage === 0;
  const prev = myStage > 0 ? ROLE_LABELS[STAGES[myStage - 1].role].toLowerCase() : "";
  const word = farm ? "Trash content" : "Defect rate";
  return (
    <div className="page skeleton" aria-busy="true">
      <span className="sr-only">Loading your dashboard</span>
      <header className="page-head">
        <div>
          <p className="kicker">Stage {myStage + 1} of {STAGES.length}, {stage.label.toLowerCase()}</p>
          {farm ? <h1>Welcome back</h1> : <L w={340} h={34} style={{ margin: "4px 0 8px" }} />}
          <p className="muted">{DASHBOARD_SUB[role]}</p>
        </div>
        {farm ? <span className="btn" aria-hidden="true">Register a lot</span> : <L w={230} h={44} />}
      </header>

      {imp && (
        <section className="tiles">
          {["Cleared for payment", "Payment not recommended", "Invalid records", "Sent to you, waiting"].map((t) => (
            <div key={t} className="tile"><div className="tile-label">{t}</div><L w={40} h={30} style={{ margin: "6px 0" }} /><L w="70%" h={10} /></div>
          ))}
        </section>
      )}

      <section className="grid-3">
        {farm ? (
          <>
            <RingCard title="Reliability score" foot={BANDS_TEXT} />
            <Card title="Lots so far">
              <div className="stat-pair"><div><L w={50} h={30} /><div className="muted small">lots registered</div></div><div><L w={90} h={30} /><div className="muted small">kg recorded</div></div></div>
              <L h={10} /><L w="80%" h={10} />
            </Card>
            <Card title="Where your cotton went"><L w="90%" /><L h={6} /><L w="60%" h={10} /><L w="90%" /><L h={6} /></Card>
          </>
        ) : (
          <>
            <Card title="Waiting for you">{[0, 1].map((i) => <div key={i} className="sk-box"><L w="55%" /><L w="80%" h={10} style={{ marginTop: 6 }} /></div>)}</Card>
            {imp ? <Card title="Recent activity"><Feed n={3} /></Card> : <RingCard title="Conversion yield" size={104} />}
            <RingCard title="Your reliability score" foot={BANDS_TEXT} />
          </>
        )}
      </section>

      {farm ? (
        <section className="grid-split">
          <Card title="Register a cotton lot">
            <p className="muted small" style={{ margin: 0 }}>The lot is checked, signed with your key and added to the ledger before it is sent. The batch ID is created for you.</p>
            <div className="fields"><Field label="Grade" /><Field label="Quantity in kg" /><Field label="Trash content %" /></div>
            <div className="fields"><Field label="Send to" /></div>
            <div className="gauges"><Gauge title="Trash content check" /></div>
          </Card>
          <Card title="Recent activity"><Feed /></Card>
        </section>
      ) : (
        <Card title={imp ? "Record receipt" : "Record"}>
          <L w="65%" h={10} />
          <div className="fields"><Field label="Grade" /><Field label="Quantity in kg" /><Field label={`${word} %`} /><Field label="GSM" />{!imp && <Field label="Send to" />}</div>
          <div className="gauges">{imp
            ? <><Gauge title="Weight received" /><Gauge title="Grade as declared" /><Gauge title="Defect rate on arrival" /><Gauge title="GSM as declared" /></>
            : <><Gauge title={`${word} check`} /><Gauge title="Yield ratio" /><Gauge title="Grade cannot improve" />{myStage > 1 && <Gauge title="GSM match" />}</>}</div>
        </Card>
      )}

      <Card title={farm ? "My lots" : imp ? "Certificates" : "Your recent entries"} note={imp ? "Payment status recalculated from the ledger each time this page opens" : "Each batch's journey through the four stages"}>
        <Table headers={farm ? ["Batch", "Grade", "Quantity", "Trash", "Sent to", "Journey", "Status"]
          : imp ? ["Batch", "From", "Grade", "Quantity", "Yield", "Defects", "GSM", "Chain", "Payment status"]
          : ["Batch", "From", "Grade", "Quantity", "Yield", "Defects", "GSM", "Sent to", "Journey", "Status"]} />
      </Card>

      {!farm && (
        <Card title={`Supplying ${prev}s`} note="Ranked by reliability score from the ledger">
          <Table headers={[ROLE_LABELS[STAGES[myStage - 1].role], "Lots sent to you", "Blocked on the way", "Passed first time", "Failed checks", "Score", "Band"]} rows={2} />
        </Card>
      )}
      {!farm && !imp && <Card title="Recent activity" className="feed-wide"><Feed /></Card>}
    </div>
  );
}

export function ActorSkeleton() {
  const { actorId } = useParams();
  return (
    <div className="page skeleton" aria-busy="true">
      <span className="sr-only">Loading the reliability score</span>
      <header className="page-head">
        <div><L w={300} h={14} /><L w={320} h={34} style={{ margin: "8px 0" }} /><p className="muted mono">{decodeURIComponent(actorId || "")}</p></div>
        <Chip w={140} />
      </header>
      <section className="grid-score">
        <Card title="Reliability score" note="Module 4">
          <div className="score-row"><Ring size={150} /><div className="score-facts" style={{ flex: 1 }}><Chip /><L w="80%" /><L w="55%" /></div></div>
          <dl className="facts">{["Entries recorded", "Blocked entries", "Upheld disputes against", "Receipt mismatches against", "Passed first time"].map((t) => <div key={t}><dt>{t}</dt><dd><L w={40} h={20} /></dd></div>)}</dl>
          <div className="card-foot">The score is the share of an actor's entries that passed every check at dispatch. Each upheld dispute, and each receipt that did not match what the actor sent, counts as one more failed record.</div>
        </Card>
        <Card title="Score over time" note="After each entry; red points are failures">
          <span className="sk" style={{ display: "block", height: 200 }} />
          <ul className="band-key"><li><span className="tag tag-good">Highly Reliable</span> <span className="muted small">85 and above</span></li><li><span className="tag tag-warn">Consistent</span> <span className="muted small">60 to 84</span></li><li><span className="tag tag-bad">Needs Review</span> <span className="muted small">below 60</span></li></ul>
        </Card>
      </section>
      <section className="grid-split">
        <Card title="Checks at dispatch" note="Every rule run on this actor's entries"><L w="90%" /><L h={6} /><L w="90%" /><L h={6} /></Card>
        <Card title="Disputes" note="Filed by or against this actor"><Feed n={2} /></Card>
      </section>
      <Card title="Entries" note="Every stage this actor recorded, newest first">
        <Table headers={["Batch", "Stage", "Grade", "Quantity", "Defects", "Checks", "Journey", "Status"]} />
      </Card>
    </div>
  );
}

export function BatchesSkeleton() {
  return (
    <div className="page skeleton" aria-busy="true">
      <span className="sr-only">Loading batches</span>
      <header className="page-head"><div><p className="kicker">Every batch on record, with the actor at each stage and their reliability score</p><h1>All batches</h1></div></header>
      <section className="tiles">
        {["Batches on record", "Complete", "In progress", "Blocked at dispatch", "Chains intact"].map((t) => <div key={t} className="tile"><div className="tile-label">{t}</div><L w={50} h={30} style={{ margin: "6px 0" }} /><L w="70%" h={10} /></div>)}
      </section>
      <div className="filters"><label className="grow">Search<span className="sk sk-input" /></label><label>Status<span className="sk sk-input" style={{ width: 140 }} /></label></div>
      <section className="card"><Table headers={["Batch", ...STAGES.map((s) => s.label), "Now", "Journey", "Status"]} rows={5} /></section>
    </div>
  );
}

export function BatchSkeleton() {
  const { batchId } = useParams();
  return (
    <div className="page skeleton" aria-busy="true">
      <span className="sr-only">Loading the batch record</span>
      <header className="page-head">
        <div><L w={280} h={14} /><h1 className="mono-head">{decodeURIComponent(batchId || "")}</h1><div className="chips"><Chip w={170} /><Chip w={120} /><Chip w={100} /><Chip w={150} /></div></div>
      </header>
      <Card title="Quantity through the chain" note="Each step is checked against the stage's allowed yield">
        <div className="flow">{STAGES.map((s, i) => <div key={s.key} className="flow-col"><div className="flow-bar-wrap"><span className="sk" style={{ display: "block", width: "64%", height: `${90 - i * 15}%` }} /></div><div className="flow-label">{s.label}</div><L w="80%" h={10} /></div>)}</div>
      </Card>
      <Card title="The ledger chain" note="Each entry stores the hash of the one before it and is signed by the actor who recorded it">
        <div className="ledger">{STAGES.map((s, i) => (
          <div key={s.key} className="ledger-step">{i > 0 && <div className="ledger-link" aria-hidden="true" />}
            <article className="block"><div className="block-seq">Entry {i}</div><div className="block-stage">{s.label}</div><L w="70%" /><L h={60} /><L w="90%" h={10} /><L w="80%" h={10} /></article>
          </div>))}
        </div>
      </Card>
      <Card title="Disputes"><L w="60%" /></Card>
      <Card title="Record integrity"><L h={40} /><Table headers={["Entry", "Link to previous", "Hash recalculated", "Signature", "Result"]} rows={4} /></Card>
    </div>
  );
}
