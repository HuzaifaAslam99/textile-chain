// Unit test: database address resolution (OE-3, SI-2).
import { test } from "node:test";
import assert from "node:assert/strict";
import dns from "node:dns";
import { resolveMongoUri, maskUri } from "../../lib/mongo-uri.js";

test("ATC-15 mongodb+srv address is converted using public DNS records", async (t) => {
  t.mock.method(dns.promises.Resolver.prototype, "resolveSrv", async () => [
    { name: "a-shard-00-00.x.mongodb.net", port: 27017 }, { name: "a-shard-00-01.x.mongodb.net", port: 27017 }]);
  t.mock.method(dns.promises.Resolver.prototype, "resolveTxt", async () => [["authSource=admin&replicaSet=atlas-a-shard-0"]]);
  const out = await resolveMongoUri("mongodb+srv://u:p%40ss@c.x.mongodb.net/textile-chain?retryWrites=true");
  assert.equal(out, "mongodb://u:p%40ss@a-shard-00-00.x.mongodb.net:27017,a-shard-00-01.x.mongodb.net:27017/textile-chain?authSource=admin&replicaSet=atlas-a-shard-0&tls=true&retryWrites=true");
  assert.equal(maskUri(out).includes("p%40ss"), false);
  assert.equal(await resolveMongoUri("mongodb://127.0.0.1:27017/t"), "mongodb://127.0.0.1:27017/t");
});
