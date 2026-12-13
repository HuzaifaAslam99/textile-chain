// SEC-3, FR3.3: who may read a batch's full ledger chain. Pure, unit-tested (tests/unit/access.test.js).
// Everyone may see a batch's public certificate (FR12.1); the full chain, with every entry's
// values, checks, hashes and signatures, is for the accounts taking part in it.

/** The accounts taking part in a batch: every actor with an entry, and the actor it was sent to next. */
export function chainMembers(batch, entries = []) {
  return new Set([...entries.map((e) => e.actorId), batch?.receiverId].filter(Boolean));
}

/** True if the signed-in account may read the batch's full chain. */
export function canReadChain(session, batch, entries) {
  if (!session) return false;
  if (session.role === "admin") return true;
  return chainMembers(batch, entries).has(session.actorId);
}
