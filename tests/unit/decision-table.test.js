// Business rules test, Decision Table-Based Testing (Module 9: the certificate's payment status;
// FR9.6 verified actors, FR10.2 blocked stages, FR10.6 receipt, FR12.2 integrity, FR13.4 disputes).
// The payment status of a batch's certificate is decided by nine conditions.
// The decision table below has 10 rules; "-" means "does not matter".
// The rules are mutually exclusive and together cover all 2^9 = 512 combinations,
// and the test runs every one of the 512 against lib/certificate.js.
//
//                                         R1  R2  R3  R4  R5  R6  R7  R8  R9  R10
// C1 Certificate issued                    N   Y   Y   Y   Y   Y   Y   Y   Y   Y
// C2 Already revoked                       -   Y   N   N   N   N   N   N   N   N
// C3 Chain intact                          -   -   N   Y   Y   Y   Y   Y   Y   Y
// C4 A dispute was upheld                  -   -   -   Y   N   N   N   N   N   N
// C5 A dispute is open                     -   -   -   -   Y   N   N   N   N   N
// C6 Receipt confirmed and matched         -   -   -   -   -   Y   N   Y   Y   Y
// C7 No stage blocked                      -   -   -   -   -   Y   -   N   Y   Y
// C8 Every actor verified                  -   -   -   -   -   Y   -   -   N   Y
// C9 Every score >= minimum (60)           -   -   -   -   -   Y   -   -   -   N
// Action                                  NI  RV  RVi RVd DS  CL  NR  NR  NR  NR
//
// NI No certificate issued, RV stays revoked (revoked earlier, permanent),
// RVi revoked now by the integrity check, RVd revoked now by an upheld dispute,
// DS payment not recommended: dispute open, CL cleared for payment, NR payment not recommended.
import { test } from "node:test";
import assert from "node:assert/strict";
import { certificateStatus } from "../../lib/certificate.js";

const C = ["issued", "revoked", "intact", "upheld", "open", "receipt", "noBlock", "verified", "scores"];
const Y = true, N = false, _ = null;
const RULES = [
  { id: "R1",  when: [N, _, _, _, _, _, _, _, _], status: "not_issued" },
  { id: "R2",  when: [Y, Y, _, _, _, _, _, _, _], status: "revoked", by: null },
  { id: "R3",  when: [Y, N, N, _, _, _, _, _, _], status: "revoked", by: "integrity" },
  { id: "R4",  when: [Y, N, Y, Y, _, _, _, _, _], status: "revoked", by: "dispute" },
  { id: "R5",  when: [Y, N, Y, N, Y, _, _, _, _], status: "disputed" },
  { id: "R6",  when: [Y, N, Y, N, N, Y, Y, Y, Y], status: "cleared" },
  { id: "R7",  when: [Y, N, Y, N, N, N, _, _, _], status: "not_recommended" },
  { id: "R8",  when: [Y, N, Y, N, N, Y, N, _, _], status: "not_recommended" },
  { id: "R9",  when: [Y, N, Y, N, N, Y, Y, N, _], status: "not_recommended" },
  { id: "R10", when: [Y, N, Y, N, N, Y, Y, Y, N], status: "not_recommended" },
];

const E = (stage, actorId, passed = true) => ({ stage, actorId, passed, grade: "B", quantityKg: 500 - stage * 10, defectRate: 1, gsm: stage ? 180 : null,
  checks: passed ? [] : [{ rule: "defect_rate", passed: false, detail: "Defect rate 3%, limit 2%" }] });

// Builds the input to certificateStatus for one combination of the nine conditions.
function build(f) {
  const actors = Object.fromEntries(["farmer1", "mill1", "maker1", "import1"].map((id) => [id, { name: id, verified: true, score: 90 }]));
  if (!f.verified) actors.mill1 = { ...actors.mill1, verified: false };
  if (!f.scores) actors.maker1 = { ...actors.maker1, score: 59 };          // boundary: one below the minimum
  const disputes = [];
  if (f.upheld) disputes.push({ disputeId: "D-UP", status: "resolved", outcome: "upheld", outcomeReason: "Lab found GSM 150" });
  if (f.open) disputes.push({ disputeId: "D-OPEN", status: "responded" });
  return {
    certificate: f.issued ? { certificateNo: "5D71-6E57-03B1-21F0", issuedAt: "2026-12-03", ...(f.revoked ? { revokedAt: "2026-12-09", revokeReason: "earlier" } : {}) } : null,
    chain: f.intact ? { valid: true, brokenAt: null } : { valid: false, brokenAt: 2 },
    batch: { status: f.receipt ? "complete" : "in_progress" },
    // a stage entry that failed its checks and was not corrected
    stageEntries: [E(0, "farmer1"), E(1, "mill1"), E(2, "maker1", f.noBlock), E(3, "import1")],
    actors, disputes, minScore: 60,
  };
}

const matches = (rule, values) => rule.when.every((w, i) => w === null || w === values[i]);

test("ATC-81 payment status decision table: every one of the 512 condition combinations gives its rule's action (FR9.6, FR10.2, FR10.6, FR12.2, FR13.4)", () => {
  const hits = Object.fromEntries(RULES.map((r) => [r.id, 0]));
  for (let n = 0; n < 2 ** C.length; n++) {
    const values = C.map((_, i) => Boolean(n & (1 << i)));
    const f = Object.fromEntries(C.map((k, i) => [k, values[i]]));
    const rules = RULES.filter((r) => matches(r, values));
    assert.equal(rules.length, 1, `combination ${JSON.stringify(f)} must match exactly one rule, matched ${rules.map((r) => r.id)}`);
    const rule = rules[0];
    hits[rule.id]++;

    const r = certificateStatus(build(f));
    assert.equal(r.status, rule.status, `${rule.id} with ${JSON.stringify(f)}`);
    if ("by" in rule) assert.equal(r.revokeNow?.by ?? null, rule.by, `${rule.id} revoked by`);

    // The six conditions shown on the certificate report the same facts as the table.
    const ok = Object.fromEntries(r.conditions.map((c) => [c.key, c.ok]));
    assert.equal(ok.integrity, f.intact);
    assert.equal(ok.receipt, f.receipt);
    assert.equal(ok.checks, f.noBlock);
    assert.equal(ok.disputes, !f.upheld && !f.open);
    assert.equal(ok.verified, f.verified);
    assert.equal(ok.scores, f.scores);
  }
  // Every rule is exercised, and the counts add up to the whole table.
  assert.deepEqual(hits, { R1: 256, R2: 128, R3: 64, R4: 32, R5: 16, R6: 1, R7: 8, R8: 4, R9: 2, R10: 1 });
});
