// Unit tests: the Module 4 Reliability Score engine (lib/score.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { computeScore, populationPrior, scoreTrail, changeReason } from "../../lib/score.js";

const ev = (...goods) => goods.map((good, i) => ({ good, at: `2026-12-0${i + 1}T00:00:00Z` }));
const P = { decay: 0.9, priorWeight: 2, floor: 20, prior: 0.8 };

test("ATC-54 FE-3 a new actor starts at the population average, and real records take over as they grow", () => {
  assert.equal(computeScore([], P), 80);                       // no records: the prior
  assert.equal(computeScore(ev(true), P), 87);                 // (1 + 1.6) / 3
  assert.equal(computeScore(ev(false), P), 53);                // (0 + 1.6) / 3, not 0
  assert.equal(computeScore(ev(...Array(30).fill(true)), P), 97); // long clean history: near 100
  assert.equal(computeScore([], { ...P, prior: 0.6 }), 60);
  assert.equal(populationPrior(9, 10), 0.9);
  assert.equal(populationPrior(0, 0, 0.8), 0.8);              // no data anywhere: the default
});

test("ATC-65 FE-2 recent records weigh more: an old failure costs less than a recent one, and an actor recovers", () => {
  const oldFailure = computeScore(ev(false, true, true, true, true), P);
  const newFailure = computeScore(ev(true, true, true, true, false), P);
  assert.ok(oldFailure > newFailure, `${oldFailure} should be above ${newFailure}`);
  assert.equal(oldFailure, 83);
  assert.equal(newFailure, 77);
  // recovery: clean records after a failure raise the score step by step
  const trail = scoreTrail(ev(false, true, true, true), P).map((t) => t.score);
  assert.deepEqual(trail, [53, 67, 74, 79]);
  // no decay (1.0) treats every record alike
  assert.equal(computeScore(ev(false, true), { ...P, decay: 1 }), computeScore(ev(true, false), { ...P, decay: 1 }));
});

test("ATC-66 FE-4 the floor: penalties stop at the floor, so an actor is never driven to 0", () => {
  const bad = ev(...Array(40).fill(false));
  assert.equal(computeScore(bad, P), 20);
  assert.equal(computeScore(bad, { ...P, floor: 0 }), 13); // without the floor the prior still holds it above 0
  assert.match(changeReason({ kind: "mismatch", by: "import1", detail: "Received 40 kg of 70 kg dispatched" }), /Receipt Mismatch raised by import1/);
  assert.match(changeReason({ kind: "entry", good: false, stageLabel: "Farm", detail: "Trash content 8%, limit 5%" }), /Farm entry failed: Trash content 8%/);
});
