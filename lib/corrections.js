// FR10.3: the sender of a blocked entry may submit a correction that references
// it; the correction is checked again. The blocked entry stays in the ledger and
// still counts against the sender's score. Pure, unit-tested.

/** The blocked entry `actorId` may correct in this batch, or null. */
export function correctionTarget(batch, stageEntries, actorId) {
  if (batch?.status !== "blocked") return null;
  const last = stageEntries.at(-1);
  if (!last || last.passed || last.actorId !== actorId || last.stage !== batch.nextStage) return null;
  return last;
}

/** Stage entries with the blocked ones that a later passing entry replaced removed. */
export function currentEntries(stageEntries) {
  const latest = {};
  for (const e of stageEntries) latest[e.stage] = e;
  return Object.values(latest).sort((a, b) => a.stage - b.stage);
}

/** Blocked entries that were later corrected: [{ blocked, correction }]. */
export function correctedPairs(stageEntries) {
  return stageEntries.filter((e) => e.correctionOf != null && e.passed)
    .map((c) => ({ blocked: stageEntries.find((e) => e.seq === c.correctionOf), correction: c }))
    .filter((p) => p.blocked);
}
