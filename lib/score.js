// Module 4: the Reliability Score engine. Pure functions, unit-tested in
// tests/unit/score.test.js. The parameters are administrator settings (FR14.5).
//
//   events   every record that counts for an actor, oldest first:
//            its own stage entries (good if they passed their checks),
//            each Receipt Mismatch against it and each dispute upheld against it (bad)
//   weight   FE-2: exponential decay by position. The newest event weighs 1, the
//            one before it `decay`, then decay², and so on, so recent behaviour
//            counts most and an actor can recover from an old failure
//   prior    FE-3: Bayesian smoothing. `priorWeight` imaginary events at the
//            population pass rate are added, so a new actor starts near the
//            average instead of at 0 or 100, and real history takes over as it grows
//   floor    FE-4: the score never falls below `floor`, so penalties cannot push
//            an actor into a permanent spiral
export const SCORE_DEFAULTS = { decay: 0.9, priorWeight: 2, floor: 20, prior: 0.8 };

export function computeScore(events, { decay = SCORE_DEFAULTS.decay, priorWeight = SCORE_DEFAULTS.priorWeight, floor = SCORE_DEFAULTS.floor, prior = SCORE_DEFAULTS.prior } = {}) {
  const n = events.length;
  let weighted = 0, weights = 0;
  events.forEach((e, i) => {
    const w = decay ** (n - 1 - i);
    weights += w;
    if (e.good) weighted += w;
  });
  const value = (weighted + priorWeight * prior) / (weights + priorWeight);
  return Math.max(floor, Math.round(value * 100));
}

// The population pass rate used as the prior, from counts across every actor.
// With no data at all it falls back to the configured default.
export function populationPrior(good, total, fallback = SCORE_DEFAULTS.prior) {
  return total > 0 ? good / total : fallback;
}

// Score after each event, for the history chart of an actor with no recorded
// score changes yet (actors from before the engine).
export function scoreTrail(events, params) {
  return events.map((e, i) => ({ ...e, score: computeScore(events.slice(0, i + 1), params) }));
}

// Plain-language reason for a score change, from the event that caused it.
export function changeReason(cause) {
  switch (cause.kind) {
    case "entry": return cause.good ? `${cause.stageLabel} entry passed every check` : `${cause.stageLabel} entry failed: ${cause.detail}`;
    case "correction": return cause.good ? `Correction of a blocked entry passed` : `Correction of a blocked entry failed: ${cause.detail}`;
    case "mismatch": return `Receipt Mismatch raised by ${cause.by}: ${cause.detail}`;
    case "dispute": return `Dispute ${cause.disputeId} upheld against this account`;
    case "rescore": return "Recalculated with the current score settings";
    default: return "Score recalculated";
  }
}
