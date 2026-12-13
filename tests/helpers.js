// Shared setup for integration tests: points the app at a separate database
// named "textile-chain-test" on the same cluster, so demo data is untouched.
import mongoose from "mongoose";
import bcrypt from "bcryptjs";

export function useTestDatabase() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("Run with --env-file=.env.local so MONGODB_URI is set");
  const u = new URL(uri);
  u.pathname = "/textile-chain-test";
  process.env.MONGODB_URI = u.toString();
  process.env.LEDGER_KEY ||= "integration-test-ledger-key";
}

export async function resetDatabase() {
  const { connectDB } = await import("../lib/db.js");
  await connectDB();
  const db = mongoose.connection.db;
  // Safety: this wipes data, so it only ever runs on the test database.
  if (db.databaseName !== "textile-chain-test") throw new Error(`Refusing to reset "${db.databaseName}"; tests must use textile-chain-test`);
  // Empty every collection instead of dropping the database: Atlas database
  // users with the "read and write" role are not allowed dropDatabase.
  const collections = await db.listCollections({}, { nameOnly: true }).toArray();
  await Promise.all(collections.filter((c) => !c.name.startsWith("system.")).map((c) => db.collection(c.name).deleteMany({})));
  const m = await import("../lib/models.js");
  await Promise.all([m.Actor, m.Batch, m.LedgerEntry, m.Certificate, m.Dispute, m.Evidence, m.Settings].map((x) => x.syncIndexes()));
}

export async function createActor(actorId, role, { verified = false } = {}) {
  const { Actor } = await import("../lib/models.js");
  const { generateActorKeys } = await import("../lib/signing.js");
  await Actor.create({ actorId, name: actorId, role, verified, verificationStatus: verified ? "verified" : "unverified", passwordHash: await bcrypt.hash("password123", 4), ...generateActorKeys() });
  return { actorId, role, name: actorId };
}

export const disconnect = () => mongoose.disconnect();
