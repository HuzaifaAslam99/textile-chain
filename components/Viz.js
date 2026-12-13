// Small server-rendered visuals shared by the dashboards, batch list and profile.
// Colour carries meaning only: green passed, red failed or blocked, amber waiting.
import { STATUS_TEXT } from "@/lib/certificate";
import { band as bandOf, BANDS } from "@/lib/insights";

const CERT_TONE = { cleared: "good", not_recommended: "warn", disputed: "warn", revoked: "bad", not_issued: "neutral" };
const BAND_TONE = { high: "good", consistent: "warn", review: "bad", none: "neutral" };

export function Chip({ tone = "neutral", children }) {
  return <span className={`tag tag-${tone}`}>{children}</span>;
}

export function BandChip({ band, score }) {
  const b = band || bandOf(score ?? null);
  return <Chip tone={BAND_TONE[b.key]}>{b.label}</Chip>;
}

// The status that matters to the person looking: blocked, in progress, or
// once the batch is complete, its payment status.
export function CertChip({ status, batchStatus, passed }) {
  if (passed === false) return <Chip tone="bad">Blocked</Chip>;
  if (status === "revoked" || status === "disputed") return <Chip tone={CERT_TONE[status]}>{STATUS_TEXT[status]}</Chip>;
  if (batchStatus === "blocked") return <Chip tone="bad">Blocked downstream</Chip>;
  if (batchStatus === "in_progress") return <Chip tone="warn">In progress</Chip>;
  return <Chip tone={CERT_TONE[status] || "neutral"}>{STATUS_TEXT[status] || "Complete"}</Chip>;
}

// Score ring: the arc is the score out of 100, coloured by band.
export function ScoreRing({ score, size = 124, label = "out of 100" }) {
  const r = size * 0.42, c = 2 * Math.PI * r, w = size * 0.097;
  const tone = BAND_TONE[bandOf(score ?? null).key];
  return (
    <svg className={`ring ring-${tone}`} width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={score == null ? "No score yet" : `Reliability score ${score} out of 100`}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" className="ring-track" strokeWidth={w} />
      {score != null && <circle cx={size / 2} cy={size / 2} r={r} fill="none" className="ring-arc" strokeWidth={w} strokeLinecap="round"
        strokeDasharray={`${(score / 100) * c} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />}
      <text x="50%" y={size * 0.5} textAnchor="middle" className="ring-num" style={{ fontSize: size * 0.27 }}>{score ?? "-"}</text>
      <text x="50%" y={size * 0.66} textAnchor="middle" className="ring-sub" style={{ fontSize: Math.max(10, size * 0.095) }}>{label}</text>
    </svg>
  );
}

// Ring for a percentage that is not a score (conversion yield).
export function PercentRing({ value, ok, size = 104 }) {
  const r = size * 0.41, c = 2 * Math.PI * r;
  return (
    <svg className={`ring ring-${ok ? "good" : "bad"}`} width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`${value} percent`}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" className="ring-track" strokeWidth={size * 0.096} />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" className="ring-arc" strokeWidth={size * 0.096} strokeLinecap="round"
        strokeDasharray={`${Math.min(100, value) / 100 * c} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      <text x="50%" y="56%" textAnchor="middle" className="ring-num" style={{ fontSize: size * 0.23 }}>{value}%</text>
    </svg>
  );
}

// A batch's four stages as four short bars, with the description below.
export function JourneyBar({ journey }) {
  if (!journey) return null;
  return (
    <div className="journey">
      <div className="journey-bars" role="img" aria-label={journey.text}>
        {journey.segments.map((s, i) => <span key={i} className={`seg seg-${s}`} />)}
      </div>
      <div className={`journey-text ${journey.failedAt >= 0 ? "is-bad" : ""}`}>{journey.text}</div>
    </div>
  );
}

// Horizontal meter for a score in a table cell.
export function ScoreMeter({ score }) {
  const tone = BAND_TONE[bandOf(score ?? null).key];
  return (
    <div className="score-meter">
      <span className="score-meter-num">{score ?? "-"}</span>
      <span className="score-meter-track"><span className={`fill-${tone}`} style={{ width: `${score ?? 0}%` }} /></span>
    </div>
  );
}

// Proportional bar split into parts: [{ n, tone, label }].
export function SplitBar({ parts, label }) {
  const total = parts.reduce((a, p) => a + p.n, 0);
  return (
    <>
      <div className="split" role="img" aria-label={label}>
        {total === 0 ? <span className="split-empty" /> : parts.filter((p) => p.n > 0).map((p) => <span key={p.label} className={`fill-${p.tone}`} style={{ flex: p.n }} />)}
      </div>
      <div className="split-key">
        {parts.map((p) => <span key={p.label}><i className={`fill-${p.tone}`} />{p.n} {p.label}</span>)}
      </div>
    </>
  );
}

// Score over time, after each entry. Band boundaries drawn as faint lines.
export function HistoryChart({ history, height = 230 }) {
  if (history.length < 2) return <p className="muted small">The chart appears after the second entry.</p>;
  const W = 720, H = height, pl = 34, pr = 12, pt = 12, pb = 26;
  const x = (i) => pl + (i / (history.length - 1)) * (W - pl - pr);
  const y = (s) => pt + (1 - s / 100) * (H - pt - pb);
  const d = history.map((h, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(h.score).toFixed(1)}`).join(" ");
  const fmt = (t) => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  return (
    <svg className="history" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Score over ${history.length} entries, from ${history[0].score} to ${history.at(-1).score}`}>
      {[100, 85, 60, 0].map((v) => (
        <g key={v}>
          <line x1={pl} x2={W - pr} y1={y(v)} y2={y(v)} className={v === 85 || v === 60 ? "history-band" : "history-grid"} />
          <text x={pl - 6} y={y(v) + 4} textAnchor="end" className="history-axis">{v}</text>
        </g>
      ))}
      <path d={d} className="history-line" />
      {history.map((h, i) => <circle key={i} cx={x(i)} cy={y(h.score)} r="4.5" className={h.passed ? "history-dot" : "history-dot is-bad"}><title>{`${fmt(h.at)}: ${h.passed ? "passed" : h.kind === "dispute" ? "dispute upheld" : "failed"}, score ${h.score}`}</title></circle>)}
      <text x={pl} y={H - 6} className="history-axis">{fmt(history[0].at)}</text>
      <text x={W - pr} y={H - 6} textAnchor="end" className="history-axis">{fmt(history.at(-1).at)}</text>
    </svg>
  );
}

export const kg = (n) => `${Number(n).toLocaleString("en-US", { maximumFractionDigits: 2 })} kg`;
export const day = (d) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

// The score on its band scale: Needs Review, Consistent, Highly Reliable.
// The marker is the score now; a faint marker shows the score before the last change.
export function ScoreScale({ score, previous }) {
  const high = BANDS[0].min, mid = BANDS[1].min;
  const showBefore = previous != null && score != null && previous !== score;
  const close = showBefore && Math.abs(previous - score) < 8; // labels would collide
  return (
    <div className="scale" role="img" aria-label={score == null ? "No score yet" : `Score ${score} on the band scale${showBefore ? `, ${previous} before the last change` : ""}`}>
      <div className="scale-track">
        <span className="scale-review" style={{ width: `${mid}%` }} />
        <span className="scale-consistent" style={{ width: `${high - mid}%` }} />
        <span className="scale-high" style={{ width: `${100 - high}%` }} />
      </div>
      <div className="scale-marks" aria-hidden="true">
        {showBefore && <><span className="scale-mark is-before" style={{ left: `${previous}%` }} />{!close && <span className="scale-label is-before" style={{ left: `${previous}%` }}>{previous}</span>}</>}
        {score != null && <><span className="scale-mark" style={{ left: `${score}%` }} /><span className="scale-label" style={{ left: `${score}%` }}>{score}</span></>}
      </div>
      <div className="scale-key" aria-hidden="true">
        <span style={{ width: `${mid}%` }}>{BANDS[2].label}</span>
        <span style={{ width: `${high - mid}%` }}>{BANDS[1].label}</span>
        <span style={{ width: `${100 - high}%`, textAlign: "right" }}>{high}+</span>
      </div>
    </div>
  );
}

// A value against its allowed range, such as conversion yield (0.70 to 1.00).
export function RangeBar({ value, lo, hi, label }) {
  const max = Math.max(hi * 1.2, value * 1.05);
  const at = (v) => `${Math.min(100, (v / max) * 100)}%`;
  const ok = value >= lo && value <= hi;
  return (
    <div className="range" role="img" aria-label={label}>
      <div className="range-track">
        <span className="range-zone" style={{ left: at(lo), width: `calc(${at(hi)} - ${at(lo)})` }} />
        <span className={`range-needle ${ok ? "" : "is-bad"}`} style={{ left: at(value) }} />
      </div>
      <div className="range-key"><span>0%</span><span>Allowed {Math.round(lo * 100)}% to {Math.round(hi * 100)}%</span></div>
    </div>
  );
}

// Where an actor sits in the chain: Farm, Mill, Manufacturer, Importer.
export function ChainPath({ stages, at }) {
  return (
    <ol className="chain-path" aria-label={`Your place in the chain: stage ${at + 1} of ${stages.length}`}>
      {stages.map((s, i) => <li key={s.key} className={i === at ? "is-you" : i < at ? "is-before" : ""}>{i === at ? `${s.label}, you` : s.label}</li>)}
    </ol>
  );
}
