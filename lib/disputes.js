// M9: the dispute workflow as a pure state machine (FE-4 and FE-5).
//   open ──respond──▶ responded
//   open / responded ──propose + accept──▶ resolved (by agreement)
//   open / responded / escalated ──laboratory report──▶ resolved (by laboratory)
//   open / responded, 14 days after filing ──▶ escalated ──ruling──▶ resolved (by administrator)
// Each action returns the fields to store on the dispute and the event that
// is signed and appended to the batch's ledger chain.

export const OUTCOMES = ["upheld", "rejected"];
export const ESCALATION_DAYS = () => Number(process.env.DISPUTE_ESCALATION_DAYS ?? 14);

export class DisputeError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

export function effectiveStatus(d, now = new Date(), days = ESCALATION_DAYS()) {
  if (d.status === "resolved" || d.status === "escalated") return d.status;
  return now - new Date(d.filedAt) >= days * 86400000 ? "escalated" : d.status;
}

export const escalatesOn = (d, days = ESCALATION_DAYS()) => new Date(new Date(d.filedAt).getTime() + days * 86400000);

const text = (v, field, max = 1000) => {
  const s = String(v ?? "").trim();
  if (!s) throw new DisputeError(`${field} is required`);
  if (s.length > max) throw new DisputeError(`${field} must be at most ${max} characters`);
  return s;
};
const outcome = (v) => {
  if (!OUTCOMES.includes(v)) throw new DisputeError("Outcome must be upheld or rejected");
  return v;
};

// chainActors: actor IDs with a stage entry in the batch. evidence: { hash, fileName } or null.
export function validateFiling({ chainActors, actor, against, reason, evidence, activeDisputes }) {
  if (!chainActors.includes(actor.actorId)) throw new DisputeError("Only an actor in this batch's chain can file a dispute", 403);
  if (!against || against === actor.actorId || !chainActors.includes(against))
    throw new DisputeError("Choose another actor in this batch's chain to file the dispute against");
  if (activeDisputes > 0) throw new DisputeError("This batch already has a dispute in progress");
  const r = text(reason, "Reason");
  if (!evidence) throw new DisputeError("Attach a file as evidence");
  return { reason: r, event: { type: "dispute_filed", against, reason: r, evidenceHash: evidence.hash } };
}

const parties = (d) => [d.filedBy, d.against];

export function applyAction(d, action, actor, input = {}, now = new Date(), days = ESCALATION_DAYS()) {
  const status = effectiveStatus(d, now, days);
  const at = now.toISOString();
  const isParty = parties(d).includes(actor.actorId);
  if (status === "resolved") throw new DisputeError("This dispute is already resolved", 409);
  const resolve = (o, reason, method, extra = {}) => ({
    set: { status: "resolved", outcome: o, outcomeReason: reason, resolvedBy: method, resolvedAt: at, ...extra },
    event: { type: "dispute_resolved", disputeId: d.disputeId, method, outcome: o, reason, ...(extra.lab ? { lab: extra.lab.name, reportNo: extra.lab.reportNo, evidenceHash: extra.lab.evidenceHash } : {}) },
  });

  switch (action) {
    case "respond": {
      if (actor.actorId !== d.against) throw new DisputeError("Only the actor the dispute is against can respond", 403);
      if (status !== "open") throw new DisputeError(status === "responded" ? "You have already responded" : "The dispute has been escalated to the administrator", 409);
      const statement = text(input.statement, "Response");
      if (!input.evidence) throw new DisputeError("Attach a file as evidence");
      return { set: { status: "responded", response: { statement, evidenceHash: input.evidence.hash, fileName: input.evidence.fileName, at } },
        event: { type: "dispute_response", disputeId: d.disputeId, statement, evidenceHash: input.evidence.hash } };
    }
    case "propose": {
      if (!isParty) throw new DisputeError("Only the two parties can propose an outcome", 403);
      if (status === "escalated") throw new DisputeError("The dispute has been escalated: the administrator will decide", 409);
      const o = outcome(input.outcome), reason = text(input.reason, "Reason");
      return { set: { proposal: { by: actor.actorId, outcome: o, reason, at } },
        event: { type: "dispute_proposal", disputeId: d.disputeId, outcome: o, reason } };
    }
    case "accept": {
      if (!isParty) throw new DisputeError("Only the two parties can accept an outcome", 403);
      if (status === "escalated") throw new DisputeError("The dispute has been escalated: the administrator will decide", 409);
      if (!d.proposal) throw new DisputeError("There is no proposed outcome to accept", 409);
      if (d.proposal.by === actor.actorId) throw new DisputeError("The other party has to accept your proposal", 403);
      return resolve(d.proposal.outcome, d.proposal.reason, "agreement");
    }
    case "lab": {
      if (!isParty) throw new DisputeError("Only the two parties can submit a laboratory report", 403);
      const name = text(input.labName, "Laboratory name", 120), reportNo = text(input.reportNo, "Report number", 60);
      const o = outcome(input.outcome);
      if (!input.evidence) throw new DisputeError("Attach the laboratory report");
      return resolve(o, `Laboratory report ${reportNo} from ${name}`, "laboratory",
        { lab: { name, reportNo, evidenceHash: input.evidence.hash, fileName: input.evidence.fileName, submittedBy: actor.actorId } });
    }
    case "rule": {
      if (actor.role !== "admin") throw new DisputeError("Only an administrator can rule on a dispute", 403);
      if (status !== "escalated") throw new DisputeError("The administrator rules only on escalated disputes", 409);
      return resolve(outcome(input.outcome), text(input.reason, "Reason"), "administrator");
    }
    default:
      throw new DisputeError("Unknown action");
  }
}
