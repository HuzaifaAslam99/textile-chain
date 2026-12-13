// Unit tests: who may read a batch's full chain (SEC-3, FR3.3).
import { test } from "node:test";
import assert from "node:assert/strict";
import { canReadChain, chainMembers } from "../../lib/access.js";

test("ATC-79 a batch's full chain is readable only by the accounts in it and administrators (SEC-3)", () => {
  const batch = { batchId: "TC-1", receiverId: "maker1" };
  const entries = [{ actorId: "F123" }, { actorId: "mill1" }];
  assert.deepEqual([...chainMembers(batch, entries)].sort(), ["F123", "maker1", "mill1"]);
  assert.equal(canReadChain({ actorId: "F123", role: "farmer" }, batch, entries), true);
  assert.equal(canReadChain({ actorId: "mill1", role: "mill" }, batch, entries), true);
  assert.equal(canReadChain({ actorId: "maker1", role: "manufacturer" }, batch, entries), true); // sent to next, must see the previous stage
  assert.equal(canReadChain({ actorId: "importer4", role: "importer" }, batch, entries), false); // not part of this batch
  assert.equal(canReadChain({ actorId: "mill2", role: "mill" }, batch, entries), false); // same role, other company
  assert.equal(canReadChain({ actorId: "admin1", role: "admin" }, batch, entries), true);
  assert.equal(canReadChain(null, batch, entries), false);
});
