// Unit tests: ordering and search for the "Send to" picker (FR10.1, Module 4 score at dispatch).
import { test } from "node:test";
import assert from "node:assert/strict";
import { orderReceivers, searchReceivers } from "../../lib/receivers.js";

const R = (actorId, name, o = {}) => ({ actorId, name, verified: true, score: null, band: "No score yet", lastSentAt: null, lotsSent: 0, ...o });
const list = [
  R("maker1", "Lahore Garments Ltd", { score: 88, lastSentAt: "2026-12-01T10:00:00Z", lotsSent: 3 }),
  R("maker2", "Sialkot Apparel Works", { score: 95 }),
  R("maker3", "Karachi Knits", { score: 61 }),
  R("maker4", "Multan Denim", { score: 70, lastSentAt: "2026-12-10T10:00:00Z", lotsSent: 1 }),
  R("maker5", "New Weavers", { verified: false }),
  R("maker6", "Faisal Fabrics", {}),
];

test("ATC-59 receivers: recent partners first, then by score; unverified accounts are never listed", () => {
  assert.deepEqual(orderReceivers(list).map((r) => r.actorId), ["maker4", "maker1", "maker2", "maker3", "maker6"]);
});

test("ATC-60 receiver search: by name or ID, verified accounts only, capped list", () => {
  const all = searchReceivers(list, "");
  assert.deepEqual(all.groups.map((g) => g.label), ["Recently sent to", "Others, by reliability score"]);
  assert.equal(all.total, 5);
  assert.deepEqual(searchReceivers(list, "lahore").groups[0].items.map((r) => r.actorId), ["maker1"]);
  assert.deepEqual(searchReceivers(list, "MAKER3").groups.flatMap((g) => g.items).map((r) => r.actorId), ["maker3"]);
  // an unverified account is not found, even by its exact ID, nor when it was a past partner
  assert.equal(searchReceivers(list, "weavers").total, 0);
  assert.equal(searchReceivers(list, "maker5").total, 0);
  const withPast = [...list, R("maker7", "Old Partner", { verified: false, lastSentAt: "2026-11-01T00:00:00Z", lotsSent: 2 })];
  assert.equal(searchReceivers(withPast, "").groups[0].items.some((r) => r.actorId === "maker7"), false);
  // 100 accounts: only the first 8 are listed, the rest are found by typing
  const many = Array.from({ length: 100 }, (_, i) => R(`m${i}`, `Mill ${i}`, { score: i }));
  const r = searchReceivers(many, "");
  assert.equal(r.shown, 8);
  assert.equal(r.total, 100);
  assert.equal(r.groups[0].items[0].actorId, "m99");
  assert.deepEqual(searchReceivers(many, "mill 42").groups[0].items.map((x) => x.actorId), ["m42"]);
  // typing an exact ID lists that account first, even among m1, m10 to m19
  assert.equal(searchReceivers(many, "m1").groups.flatMap((g) => g.items)[0].actorId, "m1");
});
