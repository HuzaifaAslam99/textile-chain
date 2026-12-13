// Rule checks run at dispatch, before an entry is accepted onto the ledger.
//
// Two kinds of check:
//  - the actor's own checks (defect rate, grade, yield, GSM). If one fails, the
//    entry is still recorded, counts against the actor's score, and the batch is
//    BLOCKED until the actor submits a correction (FR10.3).
//  - receipt checks (rule names starting "receipt_"): what arrived against what
//    the sender declared (FR4.8, FR7.4). A difference raises a Receipt Mismatch
//    against the SENDER; it never blocks the receiver or counts against it.
import { GRADES, STAGES } from "./stages.js";
import { DEFAULT_SETTINGS } from "./settings.js";

// The default thresholds. The administrator can change them (FR14.5); the
// server passes the current ones in, and these are used when none are given.
export const RULES = DEFAULT_SETTINGS;

const rank = (g) => GRADES.indexOf(g);
const pct = (x) => `${x > 0 ? "+" : ""}${(x * 100).toFixed(1)}%`;
const fmt = (x) => Math.round(x * 1000) / 10; // fraction to percentage, one decimal

// The last stage only receives: its whole entry is a receipt.
export const isReceiptStage = (stage) => stage === STAGES.length - 1;
// The mill and the manufacturer record what they received as well as what they made.
export const recordsReceivedWeight = (stage) => stage > 0 && !isReceiptStage(stage);
export const isReceiptCheck = (rule) => rule.startsWith("receipt_");

// passed: the actor's own checks all passed. mismatch: a receipt check failed.
export function outcome(checks) {
  return {
    passed: checks.filter((c) => !isReceiptCheck(c.rule)).every((c) => c.passed),
    mismatch: checks.some((c) => isReceiptCheck(c.rule) && !c.passed),
  };
}

function weightCheck(received, sent, rules) {
  const t = rules.receiptTolerance.weight;
  const diff = (received - sent) / sent;
  return { rule: "receipt_weight", passed: Math.abs(diff) <= t + 1e-9,
    detail: `Received ${received} kg of ${sent} kg dispatched (${pct(diff)}); tolerance ±${fmt(t)}%` };
}

function importerChecks(prev, input, rules) {
  const t = rules.receiptTolerance;
  const maxDefect = rules.defectThreshold[STAGES.length - 1];
  const checks = [
    weightCheck(input.quantityKg, prev.quantityKg, rules),
    { rule: "receipt_grade", passed: rank(input.grade) <= rank(prev.grade),
      detail: rank(input.grade) <= rank(prev.grade) ? `Grade ${input.grade} on arrival, grade ${prev.grade} declared` : `Grade ${input.grade} on arrival is lower than grade ${prev.grade} declared` },
    { rule: "receipt_defect", passed: input.defectRate <= maxDefect,
      detail: `Defect rate on arrival ${input.defectRate}%, limit ${maxDefect}%` },
  ];
  if (prev.gsm != null) {
    const drift = Math.abs(input.gsm - prev.gsm) / prev.gsm;
    checks.push({ rule: "receipt_gsm", passed: drift <= t.gsm + 1e-9,
      detail: `GSM ${input.gsm} on arrival, ${prev.gsm} declared, a ${(drift * 100).toFixed(1)}% difference; tolerance ±${fmt(t.gsm)}%` });
  }
  return checks;
}

export function runChecks(stage, prev, input, rules = RULES) {
  if (isReceiptStage(stage) && prev) return importerChecks(prev, input, rules);
  const checks = [];

  const max = rules.defectThreshold[stage];
  checks.push({
    rule: "defect_rate",
    passed: input.defectRate <= max,
    detail: `${stage === 0 ? "Trash content" : "Defect rate"} ${input.defectRate}%, limit ${max}%`,
  });

  if (!prev) return checks;

  // FR7.4: the weight that actually arrived, checked against what was sent.
  // The yield is then measured from what arrived, so an honest mill is not
  // blocked because its supplier overstated the quantity.
  const received = input.receivedKg ?? prev.quantityKg;
  if (input.receivedKg != null) checks.push(weightCheck(input.receivedKg, prev.quantityKg, rules));

  const gradeOk = rank(input.grade) >= rank(prev.grade);
  checks.push({
    rule: "grade_consistency",
    passed: gradeOk,
    detail: gradeOk
      ? `Grade ${input.grade} is consistent with grade ${prev.grade} from the previous stage`
      : `Grade rose from ${prev.grade} to ${input.grade}; grade cannot improve downstream`,
  });

  const [lo, hi] = rules.yieldRange[stage];
  const ratio = input.quantityKg / received;
  checks.push({
    rule: "yield_ratio",
    passed: ratio >= lo - 1e-9 && ratio <= hi + 1e-9,
    detail: `Yield ${ratio.toFixed(2)} (${received} kg ${input.receivedKg != null ? "received" : "sent"} to ${input.quantityKg} kg), expected ${lo} to ${hi}`,
  });

  if (prev.gsm != null) {
    const drift = Math.abs(input.gsm - prev.gsm) / prev.gsm;
    checks.push({
      rule: "gsm_match",
      passed: drift <= rules.gsmTolerance + 1e-9,
      detail: `GSM went from ${prev.gsm} to ${input.gsm}, a ${(drift * 100).toFixed(1)}% change; limit ${fmt(rules.gsmTolerance)}%`,
    });
  }
  return checks;
}
