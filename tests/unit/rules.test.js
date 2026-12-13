// Unit tests: dispatch rule checks (Module 2 rule layer, FR10.2 business rules).
import { test } from "node:test";
import assert from "node:assert/strict";
import { runChecks, outcome, RULES } from "../../lib/rules.js";

const farm = { grade: "A", quantityKg: 1000, defectRate: 3, gsm: null };
const mill = { grade: "A", quantityKg: 600, defectRate: 1, gsm: 180 };
const result = (stage, prev, input, rule) => runChecks(stage, prev, input).find((c) => c.rule === rule)?.passed;

test("ATC-09 valid mill entry passes every check", () => {
  const checks = runChecks(1, farm, mill);
  assert.deepEqual(checks.map((c) => c.rule), ["defect_rate", "grade_consistency", "yield_ratio"]);
  assert.ok(checks.every((c) => c.passed));
});

test("ATC-10 defect rate: limit passes, above limit blocks (boundary)", () => {
  assert.equal(result(1, farm, { ...mill, defectRate: 2 }, "defect_rate"), true);
  assert.equal(result(1, farm, { ...mill, defectRate: 2.01 }, "defect_rate"), false);
  assert.equal(result(0, null, { ...farm, defectRate: 5 }, "defect_rate"), true);
  assert.equal(result(0, null, { ...farm, defectRate: 5.5 }, "defect_rate"), false);
});

test("ATC-11 grade cannot improve downstream", () => {
  assert.equal(result(1, { ...farm, grade: "B" }, { ...mill, grade: "B" }, "grade_consistency"), true);
  assert.equal(result(1, { ...farm, grade: "B" }, { ...mill, grade: "C" }, "grade_consistency"), true);
  assert.equal(result(1, { ...farm, grade: "B" }, { ...mill, grade: "A" }, "grade_consistency"), false);
});

test("ATC-12 yield ratio must stay inside the stage range (boundaries)", () => {
  assert.equal(result(1, farm, { ...mill, quantityKg: 300 }, "yield_ratio"), true);   // 0.30
  assert.equal(result(1, farm, { ...mill, quantityKg: 900 }, "yield_ratio"), true);   // 0.90
  assert.equal(result(1, farm, { ...mill, quantityKg: 299 }, "yield_ratio"), false);  // below
  assert.equal(result(1, farm, { ...mill, quantityKg: 950 }, "yield_ratio"), false);  // above ceiling
  assert.equal(result(2, mill, { ...mill, quantityKg: 420 }, "yield_ratio"), true);   // manufacturer 0.70
  assert.equal(result(2, mill, { ...mill, quantityKg: 419 }, "yield_ratio"), false);  // below 0.70
});

test("ATC-62 importer receipt: compared with what was sent, a difference is a Receipt Mismatch (FR4.8, boundaries)", () => {
  const sent = { grade: "B", quantityKg: 70, defectRate: 2, gsm: 120 };
  const checks = runChecks(3, sent, { ...sent });
  assert.deepEqual(checks.map((c) => c.rule), ["receipt_weight", "receipt_grade", "receipt_defect", "receipt_gsm"]);
  assert.ok(checks.every((c) => c.passed));
  assert.equal(result(3, { ...sent, quantityKg: 100 }, { ...sent, quantityKg: 98 }, "receipt_weight"), true);   // -2%
  assert.equal(result(3, { ...sent, quantityKg: 100 }, { ...sent, quantityKg: 102 }, "receipt_weight"), true);  // +2%
  assert.equal(result(3, { ...sent, quantityKg: 100 }, { ...sent, quantityKg: 97.9 }, "receipt_weight"), false);
  assert.equal(result(3, sent, { ...sent, quantityKg: 40 }, "receipt_weight"), false);  // 40 of 70 kg arrived
  assert.match(runChecks(3, sent, { ...sent, quantityKg: 40 })[0].detail, /Received 40 kg of 70 kg dispatched \(-42\.9%\)/);
  assert.equal(result(3, sent, { ...sent, grade: "A" }, "receipt_grade"), true);   // better than declared is not a mismatch
  assert.equal(result(3, sent, { ...sent, grade: "C" }, "receipt_grade"), false);  // worse than declared
  assert.equal(result(3, sent, { ...sent, gsm: 126 }, "receipt_gsm"), true);   // 5.0%
  assert.equal(result(3, sent, { ...sent, gsm: 127 }, "receipt_gsm"), false); // 5.8%
  assert.equal(result(3, sent, { ...sent, defectRate: 2.5 }, "receipt_defect"), false);
  // the importer's entry has no checks of its own: a mismatch never blocks it
  assert.deepEqual(outcome(runChecks(3, sent, { ...sent, quantityKg: 40 })), { passed: true, mismatch: true });
});

test("ATC-13 GSM may drift at most 5% between stages (boundary)", () => {
  assert.equal(result(2, mill, { ...mill, grade: "A", quantityKg: 560, gsm: 189 }, "gsm_match"), true);   // 5.0%
  assert.equal(result(2, mill, { ...mill, grade: "A", quantityKg: 560, gsm: 190 }, "gsm_match"), false);  // 5.6%
  assert.equal(result(2, mill, { ...mill, grade: "A", quantityKg: 560, gsm: 150 }, "gsm_match"), false);
});

test("ATC-14 every failed check carries the declared value and the limit (USE-3)", () => {
  const [c] = runChecks(1, farm, { ...mill, defectRate: 4 }).filter((x) => !x.passed);
  assert.match(c.detail, /4%/);
  assert.match(c.detail, /limit 2%/);
});
