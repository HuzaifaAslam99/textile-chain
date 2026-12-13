// FR14.5: the thresholds an administrator can change. Pure: the defaults, the
// form fields and their validation. Saving them (with a ledger entry) is in
// lib/platform.js. A change applies to new entries only, because each recorded
// check keeps the limit it was judged against in its own text.
import { SCORE_DEFAULTS } from "./score.js";

export const DEFAULT_SETTINGS = {
  defectThreshold: [5, 2, 2, 2],               // % per stage; the farm's is trash content
  yieldRange: [null, [0.3, 0.9], [0.7, 1.0], null],
  gsmTolerance: 0.05,                          // between consecutive stages
  receiptTolerance: { weight: 0.02, gsm: 0.05 }, // receipt against what was sent (FR4.8, FR7.4)
  minScore: Number(process.env.CERT_MIN_SCORE ?? 60), // lowest score allowed in a cleared chain
  score: { decay: SCORE_DEFAULTS.decay, priorWeight: SCORE_DEFAULTS.priorWeight, floor: SCORE_DEFAULTS.floor },
};

// Every field on the administrator's form: where it lives, its label, unit and limits.
// "pct" fields are shown as percentages and stored as fractions.
export const FIELDS = [
  { key: "defectThreshold.0", label: "Farm: trash content limit", unit: "%", min: 0, max: 50, step: 0.1 },
  { key: "defectThreshold.1", label: "Textile mill: defect rate limit", unit: "%", min: 0, max: 50, step: 0.1 },
  { key: "defectThreshold.2", label: "Manufacturer: defect rate limit", unit: "%", min: 0, max: 50, step: 0.1 },
  { key: "defectThreshold.3", label: "Importer: defect rate on arrival limit", unit: "%", min: 0, max: 50, step: 0.1 },
  { key: "yieldRange.1.0", label: "Textile mill: lowest yield", unit: "ratio", min: 0.01, max: 1, step: 0.01 },
  { key: "yieldRange.1.1", label: "Textile mill: highest yield", unit: "ratio", min: 0.01, max: 1, step: 0.01 },
  { key: "yieldRange.2.0", label: "Manufacturer: lowest yield", unit: "ratio", min: 0.01, max: 1, step: 0.01 },
  { key: "yieldRange.2.1", label: "Manufacturer: highest yield", unit: "ratio", min: 0.01, max: 1, step: 0.01 },
  { key: "gsmTolerance", label: "GSM change allowed between stages", unit: "pct", min: 0, max: 50, step: 0.5 },
  { key: "receiptTolerance.weight", label: "Receipt: weight difference allowed", unit: "pct", min: 0, max: 20, step: 0.5 },
  { key: "receiptTolerance.gsm", label: "Receipt: GSM difference allowed", unit: "pct", min: 0, max: 50, step: 0.5 },
  { key: "minScore", label: "Lowest reliability score for payment", unit: "score", min: 0, max: 100, step: 1 },
  { key: "score.decay", label: "Score: weight of each older record (decay)", unit: "ratio", min: 0.5, max: 1, step: 0.01 },
  { key: "score.priorWeight", label: "Score: weight of the starting average (records)", unit: "number", min: 0, max: 20, step: 0.5 },
  { key: "score.floor", label: "Score: floor", unit: "score", min: 0, max: 60, step: 1 },
];

const get = (o, path) => path.split(".").reduce((v, k) => (v == null ? v : v[k]), o);
function set(o, path, value) {
  const keys = path.split(".");
  const last = keys.pop();
  const target = keys.reduce((v, k) => v[k], o);
  target[last] = value;
}
const clone = (o) => JSON.parse(JSON.stringify(o));

export const fieldValue = (settings, f) => {
  const v = get(settings, f.key);
  return f.unit === "pct" ? Math.round(v * 10000) / 100 : v;
};

// Settings with any missing value filled from the defaults.
export function withDefaults(values) {
  const s = clone(DEFAULT_SETTINGS);
  if (!values) return s;
  for (const f of FIELDS) {
    const v = get(values, f.key);
    if (typeof v === "number" && Number.isFinite(v)) set(s, f.key, v);
  }
  return s;
}

/**
 * Validates form input ({ "defectThreshold.0": "5", ... } as shown on the form)
 * against the current settings. Returns { settings, changes: [{ key, label, from, to }], errors }.
 */
export function applyForm(current, input) {
  const next = clone(withDefaults(current));
  const errors = [];
  for (const f of FIELDS) {
    if (!(f.key in input)) continue;
    const raw = Number(input[f.key]);
    if (input[f.key] === "" || !Number.isFinite(raw)) { errors.push(`${f.label}: enter a number`); continue; }
    if (raw < f.min || raw > f.max) { errors.push(`${f.label}: must be between ${f.min} and ${f.max}${f.unit === "pct" || f.unit === "%" ? "%" : ""}`); continue; }
    set(next, f.key, f.unit === "pct" ? raw / 100 : raw);
  }
  for (const stage of [1, 2]) {
    const [lo, hi] = next.yieldRange[stage];
    if (lo >= hi) errors.push(`${stage === 1 ? "Textile mill" : "Manufacturer"}: the lowest yield must be below the highest`);
  }
  const before = withDefaults(current);
  const changes = FIELDS.filter((f) => get(before, f.key) !== get(next, f.key))
    .map((f) => ({ key: f.key, label: f.label, from: get(before, f.key), to: get(next, f.key) }));
  return { settings: next, changes, errors };
}
