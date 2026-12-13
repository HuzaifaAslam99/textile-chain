// Ordering and search for the "Send to" picker. Pure, so it runs in the browser
// as the actor types and is unit-tested (tests/unit/receivers.test.js).

// Recent partners first (most recent first), then by reliability score, then accounts
// with no score yet. Only verified accounts can receive batches (verified-only trading).
export function orderReceivers(list) {
  const scoreOf = (r) => (r.score == null ? -1 : r.score);
  return list.filter((r) => r.verified !== false).sort((a, b) => {
    if (Boolean(a.lastSentAt) !== Boolean(b.lastSentAt)) return a.lastSentAt ? -1 : 1;
    if (a.lastSentAt && b.lastSentAt) return b.lastSentAt.localeCompare(a.lastSentAt);
    return scoreOf(b) - scoreOf(a) || a.name.localeCompare(b.name);
  });
}

const norm = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();

/**
 * Options to show for a query, by name or actor ID. An exact actor ID match is listed first.
 * Returns { groups: [{ label, items }], shown, total }
 */
export function searchReceivers(list, query = "", { limit = 8 } = {}) {
  const q = norm(query);
  const words = q ? q.split(" ") : [];
  const exact = (r) => Boolean(q) && norm(r.actorId) === q;
  const visible = orderReceivers(list).filter((r) => {
    const hay = norm(`${r.name} ${r.actorId}`);
    return words.every((w) => hay.includes(w));
  }).sort((a, b) => Number(exact(b)) - Number(exact(a)));
  const top = visible.slice(0, limit);
  const recent = top.filter((r) => r.lastSentAt);
  const rest = top.filter((r) => !r.lastSentAt);
  return {
    groups: [
      ...(recent.length ? [{ label: "Recently sent to", items: recent }] : []),
      ...(rest.length ? [{ label: recent.length ? "Others, by reliability score" : "By reliability score", items: rest }] : []),
    ],
    shown: top.length,
    total: visible.length,
  };
}
